import type { Express } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { logger } from "../../src/services/logging.js";
import { buildAuthedWorld, createUser, login } from "./auth-world.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACCOUNT_KEYS = ["createdAt", "id", "role", "updatedAt", "username"];

interface AccountView {
  id: string;
  username: string;
  role: "admin" | "user";
  createdAt: string;
  updatedAt: string;
}

function expectAccountView(account: AccountView): void {
  expect(account.id).toMatch(UUID_RE);
  expect(typeof account.username).toBe("string");
  expect(["admin", "user"]).toContain(account.role);
  expect(Number.isNaN(Date.parse(account.createdAt))).toBe(false);
  expect(Number.isNaN(Date.parse(account.updatedAt))).toBe(false);
  // 脱敏投影：绝不出现口令或散列字段。
  expect(Object.keys(account).sort()).toEqual(ACCOUNT_KEYS);
  expect(account).not.toHaveProperty("passwordHash");
  expect(account).not.toHaveProperty("password");
}

async function listUsers(app: Express, token: string): Promise<AccountView[]> {
  const res = await request(app)
    .get("/api/users")
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
  const users = res.body.users as AccountView[];
  expect(Array.isArray(users)).toBe(true);
  for (const user of users) expectAccountView(user);
  return users;
}

async function countUsers(app: Express, token: string): Promise<number> {
  return (await listUsers(app, token)).length;
}

describe("POST /api/users：管理员建号（201）", () => {
  it("可创建 admin，响应/列表脱敏且新管理员立即可登录并管理", async () => {
    const { app, admin } = await buildAuthedWorld();
    const password = "brand-new-admin-123";

    const res = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "new.admin", password, role: "admin" });

    expect(res.status).toBe(201);
    const created = res.body as AccountView;
    expectAccountView(created);
    expect(created).toMatchObject({ username: "new.admin", role: "admin" });
    // 新建账号的创建/更新时间均为 ISO 且同一时刻。
    expect(created.createdAt).toBe(created.updatedAt);
    expect(Date.parse(created.updatedAt)).toBeGreaterThanOrEqual(Date.parse(created.createdAt));
    expect(JSON.stringify(created)).not.toContain(password);

    const users = await listUsers(app, admin.token);
    expect(users.find((user) => user.id === created.id)).toEqual(created);
    expect(JSON.stringify(users)).not.toContain(password);

    // 新凭据立即可登录，且以 admin 身份访问管理接口。
    const loggedIn = await login(app, "new.admin", password);
    expect(loggedIn.user).toEqual({ id: created.id, username: "new.admin", role: "admin" });
    expect(Object.keys(loggedIn.user).sort()).toEqual(["id", "role", "username"]);
    await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${loggedIn.token}`)
      .expect(200);
  });

  it("未提供 role 时缺省 user，显式 user 同样创建普通用户；二者都不能管理账号", async () => {
    const { app, admin } = await buildAuthedWorld();

    const defaulted = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "default.user", password: "default-password-123" });
    expect(defaulted.status).toBe(201);
    expect(defaulted.body.role).toBe("user");

    const explicit = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "explicit.user", password: "explicit-password-123", role: "user" });
    expect(explicit.status).toBe(201);
    expect(explicit.body.role).toBe("user");

    const loggedIn = await login(app, "default.user", "default-password-123");
    await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${loggedIn.token}`)
      .expect(403);
    await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${loggedIn.token}`)
      .send({ username: "sneaky.user", password: "sneaky-password" })
      .expect(403);
  });
  it("用户名按规范化形式返回，可用大小写/空白不同的凭据登录", async () => {
    const { app, admin } = await buildAuthedWorld();

    const res = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "  New.User_1  ", password: "normalized-password-123", role: "user" });

    expect(res.status).toBe(201);
    expect(res.body.username).toBe("new.user_1");
    expect(res.body.createdAt).toBe(res.body.updatedAt);

    const loggedIn = await login(app, " NEW.USER_1 ", "normalized-password-123");
    expect(loggedIn.user).toEqual({ id: res.body.id, username: "new.user_1", role: "user" });
    await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${loggedIn.token}`)
      .expect(403);
  });
});

describe("POST /api/users：鉴权与错误矩阵", () => {
  it("匿名 401，普通用户 403，均不新增账号", async () => {
    const { app, admin } = await buildAuthedWorld();
    const normal = await createUser(app, admin.token, "normal", "normal-password-123");
    const before = await countUsers(app, admin.token);

    // FR-008：越权拒绝必须可诊断，但只记认证用户 UUID 与原因分类。
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    try {
      // 匿名请求在 requireAuth 即被拒绝：401 不产生审计日志（无认证用户）。
      const anonymous = await request(app)
        .post("/api/users")
        .send({ username: "anon.user", password: "anon-password-123" });
      expect(anonymous.status).toBe(401);
      expect(anonymous.body.error.code).toBe("UNAUTHORIZED");
      const anonymousList = await request(app).get("/api/users");
      expect(anonymousList.status).toBe(401);
      expect(anonymousList.body.error.code).toBe("UNAUTHORIZED");

      const forbidden = await request(app)
        .post("/api/users")
        .set("Authorization", `Bearer ${normal.token}`)
        .send({ username: "forbidden.user", password: "forbidden-password-123" });
      expect(forbidden.status).toBe(403);
      expect(forbidden.body.error.code).toBe("FORBIDDEN");

      const audit = warn.mock.calls.map((call) => call.join(" ")).join("\n");
      // 匿名请求 0 条，普通用户越权恰好 1 条。
      expect(warn.mock.calls).toHaveLength(1);
      expect(audit).toContain(`operator=${normal.user.id}`);
      expect(audit).toContain("reason=forbidden");
      expect(audit).not.toContain("forbidden.user");
      expect(audit).not.toContain("forbidden-password-123");
      expect(audit).not.toContain("anon.user");
      expect(audit).not.toContain("anon-password-123");
    } finally {
      warn.mockRestore();
    }

    await expect(countUsers(app, admin.token)).resolves.toBe(before);
    await request(app)
      .post("/api/auth/login")
      .send({ username: "anon.user", password: "anon-password-123" })
      .expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ username: "forbidden.user", password: "forbidden-password-123" })
      .expect(401);
  });

  it.each([
    ["用户名为数字", { username: 123, password: "valid-password-123" }],
    ["用户名为数组", { username: ["array"], password: "valid-password-123" }],
    ["密码为数字", { username: "num.pass", password: 12345678 }],
    ["角色大小写不符", { username: "role.case", password: "valid-password-123", role: "Admin" }],
    ["角色带空白", { username: "role.space", password: "valid-password-123", role: " admin" }],
    ["角色为数字", { username: "num.role", password: "valid-password-123", role: 1 }],
    ["用户名过短", { username: "ab", password: "valid-password-123" }],
    ["用户名含非法字符", { username: "bad name", password: "valid-password-123" }],
    ["密码过短", { username: "short.pass", password: "1234567" }],
    ["密码过长", { username: "long.pass", password: "a".repeat(129) }],
    ["角色非法", { username: "bad.role", password: "valid-password-123", role: "owner" }],
    ["角色为 null", { username: "null.role", password: "valid-password-123", role: null }],
    ["缺少用户名", { password: "valid-password-123" }],
    ["缺少密码", { username: "no.password" }],
  ])("非法输入（%s）返回 400 且不建号", async (_label, payload) => {
    const { app, admin } = await buildAuthedWorld();
    const before = await countUsers(app, admin.token);

    const res = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send(payload);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    await expect(countUsers(app, admin.token)).resolves.toBe(before);
  });

  it("失败后可用同一合法信息重试成功，重复提交只返回 409 不产生第二个账号", async () => {
    const { app, admin } = await buildAuthedWorld();
    const before = await countUsers(app, admin.token);

    await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "retry.user", password: "short" })
      .expect(400);
    await expect(countUsers(app, admin.token)).resolves.toBe(before);

    const retried = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "retry.user", password: "retry-password-123", role: "user" });
    expect(retried.status).toBe(201);
    await expect(countUsers(app, admin.token)).resolves.toBe(before + 1);
    await login(app, "retry.user", "retry-password-123");

    const duplicate = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "retry.user", password: "retry-password-123", role: "user" });
    expect(duplicate.status).toBe(409);
    await expect(countUsers(app, admin.token)).resolves.toBe(before + 1);
  });

  it("重复用户名（规范化后）返回 409，响应与列表都不新增记录", async () => {
    const { app, admin } = await buildAuthedWorld();
    await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "bob", password: "bob-password-123" })
      .expect(201);
    const before = await countUsers(app, admin.token);

    const duplicate = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "  BOB  ", password: "bob-password-456" });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("CONFLICT");
    // 失败响应只有错误体，不回显口令/散列，也不返回账号视图。
    expect(Object.keys(duplicate.body)).toEqual(["error"]);
    expect(duplicate.body).not.toHaveProperty("password");
    expect(duplicate.body).not.toHaveProperty("passwordHash");
    expect(JSON.stringify(duplicate.body)).not.toContain("bob-password-456");
    await expect(countUsers(app, admin.token)).resolves.toBe(before);

    // 原账号仍可登录，重复请求没有覆盖口令。
    await login(app, "bob", "bob-password-123");
    await request(app)
      .post("/api/auth/login")
      .send({ username: "bob", password: "bob-password-456" })
      .expect(401);
  });
});
