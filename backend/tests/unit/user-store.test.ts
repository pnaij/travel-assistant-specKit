import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import type { User } from "../../src/domain/types.js";
import { UsernameExistsError, createUserStore } from "../../src/services/auth/user.store.js";
import { TEST_KEY, makeTempDir } from "../helpers.js";

// 受控 I/O 延迟：旧实现把「读 → 改 → 写」拆在多个独立 await 上，并发调用会
// 读到同一份快照并互相覆盖。给 users.enc 的读/写加固定延迟，可让该竞态在测试中
// 确定性复现，而不是依赖调度碰运气。串行队列实现下延迟只影响耗时、不影响结果。
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = (await importOriginal()) as typeof import("node:fs/promises");
  const IO_DELAY_MS = 25;
  const delayForUsersFile = async (target: unknown): Promise<void> => {
    if (typeof target === "string" && target.includes("users.enc")) {
      await new Promise((resolve) => setTimeout(resolve, IO_DELAY_MS));
    }
  };
  const readFileWithDelay = (async (...args: unknown[]) => {
    await delayForUsersFile(args[0]);
    return (actual.readFile as unknown as (...a: unknown[]) => Promise<unknown>)(...args);
  }) as typeof actual.readFile;
  const writeFileWithDelay = (async (...args: unknown[]) => {
    await delayForUsersFile(args[0]);
    return (actual.writeFile as unknown as (...a: unknown[]) => Promise<void>)(...args);
  }) as typeof actual.writeFile;
  return { ...actual, readFile: readFileWithDelay, writeFile: writeFileWithDelay };
});

async function makeStore() {
  return createUserStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
}

describe("加密用户仓库（users.enc）", () => {
  it("重复用户名拒绝（规范化后比较）", async () => {
    const store = await makeStore();
    await store.create({ username: "Alice", passwordHash: "hash-a" });

    await expect(
      store.create({ username: "alice", passwordHash: "hash-b" }),
    ).rejects.toBeInstanceOf(UsernameExistsError);
    await expect(
      store.create({ username: "  ALICE  ", passwordHash: "hash-c" }),
    ).rejects.toBeInstanceOf(UsernameExistsError);
  });

  it("用户名规范化：去首尾空白 + 统一小写", async () => {
    const store = await makeStore();
    const created = await store.create({ username: "  Alice  ", passwordHash: "hash" });

    expect(created.username).toBe("alice");
    await expect(store.findByUsername("ALICE")).resolves.toMatchObject({ id: created.id });
    await expect(store.findByUsername(" alice ")).resolves.toMatchObject({ id: created.id });
  });

  it("角色变更即时生效", async () => {
    const store = await makeStore();
    const created = await store.create({ username: "alice", passwordHash: "hash", role: "user" });

    const updated = await store.setRole(created.id, "admin");
    expect(updated.role).toBe("admin");
    await expect(store.getById(created.id)).resolves.toMatchObject({ role: "admin" });
    await expect(store.findByUsername("alice")).resolves.toMatchObject({ role: "admin" });
  });

  it("密文文件不含明文用户名", async () => {
    const dir = await makeTempDir();
    const store = createUserStore({ dataDir: dir, keyBase64: TEST_KEY });
    await store.create({ username: "alice", passwordHash: "hash" });

    const ciphertext = await readFile(`${dir}/users.enc`, "utf8");
    expect(ciphertext).not.toContain("alice");
    expect(ciphertext).not.toContain("Alice");
  });
});

describe("并发写入回归（串行仓库写队列）", () => {
  it("并发创建不同用户名时两条记录都保留", async () => {
    const store = await makeStore();

    await Promise.all([
      store.create({ username: "alice", passwordHash: "hash-a" }),
      store.create({ username: "bob", passwordHash: "hash-b" }),
    ]);

    const users = await store.list();
    expect(users).toHaveLength(2);
    expect(users.map((user) => user.username).sort()).toEqual(["alice", "bob"]);
  });

  it("并发创建同规范化用户名最多成功一次", async () => {
    const store = await makeStore();

    const results = await Promise.allSettled([
      store.create({ username: "Carol", passwordHash: "hash-a" }),
      store.create({ username: "  carol  ", passwordHash: "hash-b" }),
    ]);

    const fulfilled = results.filter((entry) => entry.status === "fulfilled");
    const rejected = results.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(UsernameExistsError);
    await expect(store.list()).resolves.toHaveLength(1);
  });

  it("并发角色与密码修改不丢用户、不丢更新", async () => {
    const store = await makeStore();
    const alice = await store.create({ username: "alice", passwordHash: "hash-a" });
    const bob = await store.create({ username: "bob", passwordHash: "hash-b" });

    await Promise.all([store.setRole(alice.id, "admin"), store.setPassword(bob.id, "hash-b-new")]);

    const users = await store.list();
    expect(users).toHaveLength(2);
    expect(users.find((user) => user.id === alice.id)).toMatchObject({
      role: "admin",
      passwordHash: "hash-a",
    });
    expect(users.find((user) => user.id === bob.id)).toMatchObject({
      role: "user",
      passwordHash: "hash-b-new",
    });
  });

  it("失败操作后队列仍可继续处理后续写入", async () => {
    const store = await makeStore();
    await store.create({ username: "alice", passwordHash: "hash-a" });

    await expect(
      store.create({ username: "ALICE", passwordHash: "hash-b" }),
    ).rejects.toBeInstanceOf(UsernameExistsError);
    await expect(store.setRole("00000000-0000-4000-8000-000000000000", "admin")).rejects.toThrow(
      "用户不存在。",
    );

    const bob = await store.create({ username: "bob", passwordHash: "hash-c" });
    await expect(store.getById(bob.id)).resolves.toMatchObject({ username: "bob" });
    await expect(store.list()).resolves.toHaveLength(2);
  });

  it("mutate 串行执行读改写并返回操作结果", async () => {
    const store = await makeStore();
    const now = new Date().toISOString();
    const appendUser = (id: string, username: string) =>
      store.mutate<User>(async (users) => {
        const user: User = {
          id,
          username,
          passwordHash: "hash",
          role: "user",
          createdAt: now,
          updatedAt: now,
        };
        return { users: [...users, user], result: user };
      });

    const [first, second] = await Promise.all([
      appendUser("00000000-0000-4000-8000-000000000001", "alpha"),
      appendUser("00000000-0000-4000-8000-000000000002", "beta"),
    ]);

    expect(first.username).toBe("alpha");
    expect(second.username).toBe("beta");
    const users = await store.list();
    expect(users).toHaveLength(2);
    expect(users.map((user) => user.username).sort()).toEqual(["alpha", "beta"]);
  });
});
