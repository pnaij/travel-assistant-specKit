import { describe, expect, it, vi } from "vitest";
import type { Role, User } from "../../src/domain/types.js";
import { createUserStore } from "../../src/services/auth/user.store.js";
import { verifyPassword } from "../../src/services/crypto/password.js";
import { logger } from "../../src/services/logging.js";
import {
  AccountForbiddenError,
  AccountTargetNotFoundError,
  AccountUsernameExistsError,
  InvalidPasswordError,
  InvalidRoleError,
  InvalidUsernameError,
  SelfDemotionError,
  createAccountService,
} from "../../src/services/users/account.service.js";
import { TEST_KEY, makeTempDir } from "../helpers.js";

interface TestWorld {
  store: ReturnType<typeof createUserStore>;
  service: ReturnType<typeof createAccountService>;
  admin: User;
  member: User;
  revoked: string[];
}

/** 建号服务只依赖 UserStore；操作者口令无需真实哈希，角色才是权限判定依据。 */
async function makeWorld(): Promise<TestWorld> {
  const store = createUserStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
  const revoked: string[] = [];
  const service = createAccountService({
    userStore: store,
    revokeUserTokens: (userId) => {
      revoked.push(userId);
    },
  });
  const admin = await store.create({
    username: "admin",
    passwordHash: "admin-hash",
    role: "admin",
  });
  const member = await store.create({
    username: "member",
    passwordHash: "member-hash",
    role: "user",
  });
  return { store, service, admin, member, revoked };
}

function expectIsoTimestamp(value: string): void {
  expect(typeof value).toBe("string");
  expect(Number.isNaN(Date.parse(value))).toBe(false);
}

describe("AccountService.create：两类角色与缺省角色", () => {
  it("管理员可显式创建 admin 与 user，返回可校验的哈希与 ISO 时间戳", async () => {
    const { store, service, admin } = await makeWorld();

    const createdAdmin = await service.create(admin, {
      username: "new.admin",
      password: "new-admin-password",
      role: "admin",
    });
    const createdUser = await service.create(admin, {
      username: "new.user",
      password: "new-user-password",
      role: "user",
    });

    expect(createdAdmin).toMatchObject({ username: "new.admin", role: "admin" });
    expect(createdUser).toMatchObject({ username: "new.user", role: "user" });
    for (const created of [createdAdmin, createdUser]) {
      expect(created.id).toMatch(/^[0-9a-f-]{36}$/i);
      expectIsoTimestamp(created.createdAt);
      expectIsoTimestamp(created.updatedAt);
      expect(created.createdAt).toBe(created.updatedAt);
      // 只落不可逆 scrypt 摘要，绝不等于明文口令。
      expect(created.passwordHash).not.toBe("new-admin-password");
      expect(created.passwordHash).not.toBe("new-user-password");
      expect(created.passwordHash.startsWith("scrypt$")).toBe(true);
    }
    await expect(verifyPassword("new-admin-password", createdAdmin.passwordHash)).resolves.toBe(
      true,
    );
    await expect(verifyPassword("new-user-password", createdUser.passwordHash)).resolves.toBe(true);

    const persisted = await store.list();
    expect(persisted).toHaveLength(4);
    expect(persisted.map((user) => user.role).sort()).toEqual(["admin", "admin", "user", "user"]);
  });

  it("未提供 role 时缺省为 user", async () => {
    const { service, admin } = await makeWorld();

    const created = await service.create(admin, {
      username: "default.role",
      password: "default-password",
    });

    expect(created.role).toBe("user");
  });

  it("用户名按规范化形式落库并支持 Unicode 字母", async () => {
    const { service, admin } = await makeWorld();

    const created = await service.create(admin, {
      username: "  旅.行_者-1  ",
      password: "unicode-password",
      role: "user",
    });

    expect(created.username).toBe("旅.行_者-1");
  });
});

describe("AccountService.create：输入校验", () => {
  it.each(["ab", "a".repeat(65), "bad name", "bad/name", "@@@"])(
    "非法用户名 %j 被拒绝且不落库",
    async (username) => {
      const { store, service, admin } = await makeWorld();
      const before = await store.count();

      await expect(
        service.create(admin, { username, password: "valid-password" }),
      ).rejects.toBeInstanceOf(InvalidUsernameError);
      await expect(store.count()).resolves.toBe(before);
    },
  );

  it("密码短于 8 位或长于 128 位被拒绝且不落库", async () => {
    const { store, service, admin } = await makeWorld();
    const before = await store.count();

    await expect(
      service.create(admin, { username: "short.pass", password: "1234567" }),
    ).rejects.toBeInstanceOf(InvalidPasswordError);
    await expect(
      service.create(admin, { username: "long.pass", password: "a".repeat(129) }),
    ).rejects.toBeInstanceOf(InvalidPasswordError);
    await expect(store.count()).resolves.toBe(before);
  });

  it("用户名 3/64 位边界与允许字符可创建，去除首尾空白后不足 3 位被拒绝", async () => {
    const { service, admin } = await makeWorld();

    const min = await service.create(admin, { username: "ab9", password: "valid-password" });
    expect(min.username).toBe("ab9");
    const maxName = `a${"b".repeat(62)}9`; // 恰好 64 位
    const max = await service.create(admin, { username: maxName, password: "valid-password" });
    expect(max.username).toBe(maxName);
    const allowed = await service.create(admin, {
      username: "A.b_c-d9",
      password: "valid-password",
    });
    expect(allowed.username).toBe("a.b_c-d9");

    await expect(
      service.create(admin, { username: "  ab  ", password: "valid-password" }),
    ).rejects.toBeInstanceOf(InvalidUsernameError);
  });

  it("密码边界 8 与 128 位可创建", async () => {
    const { service, admin } = await makeWorld();

    await expect(
      service.create(admin, { username: "min.pass", password: "12345678" }),
    ).resolves.toMatchObject({ username: "min.pass" });
    await expect(
      service.create(admin, { username: "max.pass", password: "a".repeat(128) }),
    ).resolves.toMatchObject({ username: "max.pass" });
  });

  it.each(["owner", "Admin", "ADMIN", " admin", "", null, 1, true])(
    "非法角色 %j 被拒绝且不落库",
    async (role) => {
      const { store, service, admin } = await makeWorld();
      const before = await store.count();

      await expect(
        service.create(admin, {
          username: "bad.role",
          password: "valid-password",
          role: role as Role,
        }),
      ).rejects.toBeInstanceOf(InvalidRoleError);
      await expect(store.count()).resolves.toBe(before);
    },
  );

  it("重复用户名按规范化比较拒绝，且只保留一条记录", async () => {
    const { store, service, admin } = await makeWorld();
    await service.create(admin, { username: "Alice", password: "alice-password" });

    await expect(
      service.create(admin, { username: "  ALICE  ", password: "other-password" }),
    ).rejects.toBeInstanceOf(AccountUsernameExistsError);

    const alices = (await store.list()).filter((user) => user.username === "alice");
    expect(alices).toHaveLength(1);
  });
});

describe("AccountService.create：权限与审计", () => {
  it("普通用户即使输入合法也不能建号", async () => {
    const { store, service, member } = await makeWorld();
    const before = await store.count();

    await expect(
      service.create(member, {
        username: "forbidden.create",
        password: "valid-password",
        role: "user",
      }),
    ).rejects.toBeInstanceOf(AccountForbiddenError);
    await expect(store.count()).resolves.toBe(before);
  });

  it("失败审计只记录操作者与原因，绝不包含密码或散列", async () => {
    const info = vi.spyOn(logger, "info").mockImplementation(() => {});
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    try {
      const { service, admin } = await makeWorld();
      const password = "super-secret-password";
      const created = await service.create(admin, {
        username: "audit.user",
        password,
        role: "user",
      });
      await expect(
        service.create(admin, { username: "AUDIT.USER", password: "another-secret" }),
      ).rejects.toBeInstanceOf(AccountUsernameExistsError);
      await expect(
        service.create(admin, { username: "x", password: "invalid-secret" }),
      ).rejects.toBeInstanceOf(InvalidUsernameError);

      const output = [...info.mock.calls, ...warn.mock.calls]
        .map((call) => call.join(" "))
        .join("\n");
      expect(output).toBeTruthy();
      expect(output).not.toContain(password);
      expect(output).not.toContain("another-secret");
      expect(output).not.toContain("invalid-secret");
      expect(output).not.toContain(created.passwordHash);
      expect(output).not.toContain("scrypt$");
      // 审计只应引用 UUID 与错误分类。
      expect(output).toContain(admin.id);
      expect(output).toContain(created.id);
    } finally {
      info.mockRestore();
      warn.mockRestore();
    }
  });
});

describe("AccountService.create：失败审计分类", () => {
  it("每个失败分支只记录原因类别，不含用户名、密码与散列", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const info = vi.spyOn(logger, "info").mockImplementation(() => {});
    try {
      const { service, admin, member } = await makeWorld();
      const failures: Array<[string, () => Promise<unknown>]> = [
        [
          "forbidden",
          () =>
            service.create(member, {
              username: "forbidden.secret",
              password: "forbidden-secret-pw",
            }),
        ],
        [
          "invalid-username",
          () =>
            service.create(admin, {
              username: "bad secret name",
              password: "invalid-user-secret-pw",
            }),
        ],
        [
          "invalid-password",
          () => service.create(admin, { username: "short.secret", password: "short7" }),
        ],
        [
          "invalid-role",
          () =>
            service.create(admin, {
              username: "role.secret",
              password: "role-secret-pw",
              role: "owner" as Role,
            }),
        ],
        [
          "username-exists",
          () => service.create(admin, { username: "admin", password: "duplicate-secret-pw" }),
        ],
      ];
      for (const [, run] of failures) {
        await expect(run()).rejects.toBeInstanceOf(Error);
      }

      const output = warn.mock.calls.map((call) => call.join(" ")).join("\n");
      for (const [reason] of failures) {
        expect(output).toContain(`reason=${reason}`);
      }
      for (const secret of [
        "forbidden.secret",
        "bad secret name",
        "short.secret",
        "role.secret",
        "forbidden-secret-pw",
        "invalid-user-secret-pw",
        "short7",
        "role-secret-pw",
        "duplicate-secret-pw",
      ]) {
        expect(output).not.toContain(secret);
      }
      expect(output).not.toContain("scrypt$");
      // 失败路径不得打成功日志。
      expect(info.mock.calls).toHaveLength(0);
    } finally {
      warn.mockRestore();
      info.mockRestore();
    }
  });
});

describe("AccountService.create：并发与仓库串行化", () => {
  it("并发创建同规范化用户名最多成功一次", async () => {
    const { store, service, admin } = await makeWorld();
    const before = await store.count();

    // 两条请求都进入 AccountService，经 UserStore.mutate / WriteQueue 串行执行：
    // 后执行者在同一临界区看到先写入的记录，因此只可能成功一次。
    const results = await Promise.allSettled([
      service.create(admin, { username: "Carol", password: "carol-password" }),
      service.create(admin, { username: "  carol  ", password: "carol-password-2" }),
    ]);

    const fulfilled = results.filter((entry) => entry.status === "fulfilled");
    const rejected = results.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(AccountUsernameExistsError);
    await expect(store.count()).resolves.toBe(before + 1);
  });

  it("服务 create 与仓库旧 create/setRole 混合并发不丢用户、不丢更新", async () => {
    const { store, service, admin } = await makeWorld();
    const alice = await service.create(admin, {
      username: "alice",
      password: "alice-password",
    });

    // 重入说明：AccountService.create 与 UserStore.create / setRole 共用同一个
    // WriteQueue，因此这一批调用即使交错排队，也不会基于旧快照互相覆盖。
    const [carol, bob, promoted] = await Promise.all([
      service.create(admin, { username: "carol", password: "carol-password", role: "admin" }),
      store.create({ username: "bob", passwordHash: "bob-hash", role: "user" }),
      store.setRole(alice.id, "admin"),
      service.create(admin, { username: "dave", password: "dave-password" }),
    ]);

    expect(carol).toMatchObject({ username: "carol", role: "admin" });
    expect(bob).toMatchObject({ username: "bob", role: "user" });
    expect(promoted).toMatchObject({ id: alice.id, role: "admin" });

    const users = await store.list();
    expect(users).toHaveLength(6);
    expect(users.find((user) => user.id === alice.id)).toMatchObject({ role: "admin" });
    expect(users.map((user) => user.username).sort()).toEqual([
      "admin",
      "alice",
      "bob",
      "carol",
      "dave",
      "member",
    ]);
  });
});

describe("AccountService.setRole：本人降权保护与角色不变式", () => {
  async function makeTwoAdmins(): Promise<TestWorld & { second: User }> {
    const world = await makeWorld();
    const second = await world.store.create({
      username: "second.admin",
      passwordHash: "second-hash",
      role: "admin",
    });
    return { ...world, second };
  }

  it("存在第二名管理员时本人降权仍被拒绝，角色/更新时间不变且不吊销令牌", async () => {
    const { store, service, admin, revoked } = await makeTwoAdmins();
    const before = await store.getById(admin.id);

    await expect(service.setRole(admin, admin.id, "user")).rejects.toBeInstanceOf(
      SelfDemotionError,
    );

    await expect(store.getById(admin.id)).resolves.toEqual(before);
    expect(revoked).toEqual([]);
  });

  it("本人 admin->admin 属成功变更，按既有规则吊销目标（本人）令牌", async () => {
    const { service, admin, revoked } = await makeWorld();

    const updated = await service.setRole(admin, admin.id, "admin");

    expect(updated).toMatchObject({ id: admin.id, role: "admin" });
    expect(revoked).toEqual([admin.id]);
  });

  it("管理员可降级另一名管理员；仅剩一名后本人自降仍被拒", async () => {
    const { store, service, admin, second, revoked } = await makeTwoAdmins();

    const updated = await service.setRole(admin, second.id, "user");

    expect(updated).toMatchObject({ id: second.id, role: "user" });
    expect(revoked).toEqual([second.id]);
    const admins = (await store.list()).filter((user) => user.role === "admin");
    expect(admins.map((user) => user.id)).toEqual([admin.id]);
    await expect(service.setRole(admin, admin.id, "user")).rejects.toBeInstanceOf(
      SelfDemotionError,
    );
  });

  it("普通用户即使只操作自己也被拒绝，角色不变且不吊销令牌", async () => {
    const { store, service, admin, member, revoked } = await makeWorld();

    await expect(service.setRole(member, member.id, "user")).rejects.toBeInstanceOf(
      AccountForbiddenError,
    );
    await expect(service.setRole(member, admin.id, "admin")).rejects.toBeInstanceOf(
      AccountForbiddenError,
    );

    await expect(store.getById(admin.id)).resolves.toMatchObject({ role: "admin" });
    await expect(store.getById(member.id)).resolves.toMatchObject({ role: "user" });
    expect(revoked).toEqual([]);
  });

  it("目标不存在返回可映射错误，不写库也不吊销令牌", async () => {
    const { store, service, admin, revoked } = await makeWorld();
    const before = await store.list();

    await expect(
      service.setRole(admin, "00000000-0000-4000-8000-000000000000", "user"),
    ).rejects.toBeInstanceOf(AccountTargetNotFoundError);

    await expect(store.list()).resolves.toEqual(before);
    expect(revoked).toEqual([]);
  });

  it("按 User.id 而非用户名判断本人：同规范化名的不同账号可被降级", async () => {
    const { store, service, admin, revoked } = await makeWorld();
    const twin = await store.mutate(async (users) => {
      const duplicate: User = { ...admin, id: "twin-admin-id", username: "ADMIN" };
      return { users: [...users, duplicate], result: duplicate };
    });

    // 两者规范化用户名同为 admin，但 id 不同，因此 twin 是“他人”而非本人。
    const updated = await service.setRole(admin, twin.id, "user");

    expect(updated).toMatchObject({ id: twin.id, role: "user" });
    expect(revoked).toEqual([twin.id]);
    // 本人 id 的自降仍必须被拒绝，不能因用户名相同而误伤/误放行。
    await expect(service.setRole(admin, admin.id, "user")).rejects.toBeInstanceOf(
      SelfDemotionError,
    );
  });

  it("并发双向降级只成功一个，最终保留一名管理员且不丢用户", async () => {
    const { store, service, admin, member, second, revoked } = await makeTwoAdmins();

    const results = await Promise.allSettled([
      service.setRole(admin, second.id, "user"),
      service.setRole(second, admin.id, "user"),
    ]);

    const fulfilled = results.filter((entry) => entry.status === "fulfilled");
    const rejected = results.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(AccountForbiddenError);

    const users = await store.list();
    // 原列表为 admin/member/second；并发降级不得丢用户。
    expect(users).toHaveLength(3);
    expect(users.map((user) => user.id).sort()).toEqual([admin.id, member.id, second.id].sort());
    expect(users.filter((user) => user.role === "admin")).toHaveLength(1);
    // 失败请求不得额外吊销令牌：只有被降级目标的一枚。
    expect(revoked).toHaveLength(1);
    expect([admin.id, second.id]).toContain(revoked[0]);
  });

  it("角色变更与并发建号共用写队列，不丢用户或更新", async () => {
    const { store, service, admin } = await makeTwoAdmins();
    const second = (await store.list()).find((user) => user.username === "second.admin");
    if (!second) throw new Error("missing second admin");

    const [demoted, created, rawCreated] = await Promise.all([
      service.setRole(admin, second.id, "user"),
      service.create(admin, { username: "carol", password: "carol-password" }),
      store.create({ username: "dave", passwordHash: "dave-hash", role: "user" }),
    ]);

    expect(demoted).toMatchObject({ id: second.id, role: "user" });
    expect(created).toMatchObject({ username: "carol", role: "user" });
    expect(rawCreated).toMatchObject({ username: "dave", role: "user" });
    const users = await store.list();
    expect(users).toHaveLength(5);
    expect(users.find((user) => user.id === second.id)).toMatchObject({ role: "user" });
    expect(users.find((user) => user.id === admin.id)).toMatchObject({ role: "admin" });
    expect(users.map((user) => user.username).sort()).toEqual([
      "admin",
      "carol",
      "dave",
      "member",
      "second.admin",
    ]);
  });

  it("成功与拒绝审计只含 UUID/角色/分类，不含用户名或散列", async () => {
    const info = vi.spyOn(logger, "info").mockImplementation(() => {});
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    try {
      const { service, admin, second } = await makeTwoAdmins();

      await service.setRole(admin, second.id, "user");
      await expect(service.setRole(admin, admin.id, "user")).rejects.toBeInstanceOf(
        SelfDemotionError,
      );

      const success = info.mock.calls.map((call) => call.join(" ")).join("\n");
      const failure = warn.mock.calls.map((call) => call.join(" ")).join("\n");
      expect(success).toContain(`operator=${admin.id}`);
      expect(success).toContain(`target=${second.id}`);
      expect(success).toContain("role=user");
      expect(failure).toContain(`operator=${admin.id}`);
      expect(failure).toContain("reason=self-demotion");
      for (const output of [success, failure]) {
        expect(output).not.toContain("second.admin");
        expect(output).not.toContain("admin-hash");
        expect(output).not.toContain("second-hash");
      }
    } finally {
      info.mockRestore();
      warn.mockRestore();
    }
  });
});
