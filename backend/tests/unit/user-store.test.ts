import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { UsernameExistsError, createUserStore } from "../../src/services/auth/user.store.js";
import { TEST_KEY, makeTempDir } from "../helpers.js";

describe("加密用户仓库（users.enc）", () => {
  it("重复用户名拒绝（规范化后比较）", async () => {
    const store = createUserStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
    await store.create({ username: "Alice", passwordHash: "hash-a" });

    await expect(
      store.create({ username: "alice", passwordHash: "hash-b" }),
    ).rejects.toBeInstanceOf(UsernameExistsError);
    await expect(
      store.create({ username: "  ALICE  ", passwordHash: "hash-c" }),
    ).rejects.toBeInstanceOf(UsernameExistsError);
  });

  it("用户名规范化：去首尾空白 + 统一小写", async () => {
    const store = createUserStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
    const created = await store.create({ username: "  Alice  ", passwordHash: "hash" });

    expect(created.username).toBe("alice");
    await expect(store.findByUsername("ALICE")).resolves.toMatchObject({ id: created.id });
    await expect(store.findByUsername(" alice ")).resolves.toMatchObject({ id: created.id });
  });

  it("角色变更即时生效", async () => {
    const store = createUserStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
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
