import type { Express } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { logger } from "../../src/services/logging.js";
import { buildAuthedWorld, createUser, login } from "./auth-world.js";
import type { LoginResult } from "./auth-world.js";

interface AccountView {
  id: string;
  username: string;
  role: "admin" | "user";
  createdAt: string;
  updatedAt: string;
}

async function createAdmin(
  app: Express,
  adminToken: string,
  username: string,
  password: string,
): Promise<LoginResult> {
  const res = await request(app)
    .post("/api/users")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ username, password, role: "admin" });
  if (res.status !== 201) {
    throw new Error(`创建管理员失败（${res.status}）：${JSON.stringify(res.body)}`);
  }
  return login(app, username, password);
}

async function listAccounts(app: Express, token: string): Promise<AccountView[]> {
  const res = await request(app)
    .get("/api/users")
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
  return res.body.users as AccountView[];
}

function roleOf(accounts: AccountView[], id: string): string | undefined {
  return accounts.find((account) => account.id === id)?.role;
}

describe("PATCH /api/users/:id/role：管理员自降保护（FR-005–FR-008）", () => {
  it("已有两名管理员时本人直接改自己为 user 返回 400，角色不变且令牌仍有效", async () => {
    const { app, admin } = await buildAuthedWorld();
    const second = await createAdmin(app, admin.token, "second.admin", "second-password-123");
    const before = await listAccounts(app, admin.token);
    expect(roleOf(before, admin.user.id)).toBe("admin");
    expect(roleOf(before, second.user.id)).toBe("admin");
    expect(before.filter((account) => account.role === "admin")).toHaveLength(2);

    const res = await request(app)
      .patch(`/api/users/${admin.user.id}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "user" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({
      code: "BAD_REQUEST",
      message: "不能将自己降为普通用户。",
    });

    // 拒绝后当前令牌仍有效，角色与其他账号数据均不变。
    const after = await listAccounts(app, admin.token);
    expect(after).toEqual(before);
    expect(roleOf(after, admin.user.id)).toBe("admin");
    await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200)
      .expect((me) => {
        expect(me.body).toMatchObject({ id: admin.user.id, role: "admin" });
      });
    // 第二名管理员未受影响。
    await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${second.token}`)
      .expect(200)
      .expect((me) => {
        expect(me.body).toMatchObject({ id: second.user.id, role: "admin" });
      });
  });

  it("路径目标是 User.id 而不是用户名：用用户名作路径返回 404 且不改角色", async () => {
    const { app, admin } = await buildAuthedWorld();
    await createAdmin(app, admin.token, "second.admin", "second-password-123");

    const res = await request(app)
      .patch(`/api/users/${admin.user.username}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "user" });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200)
      .expect((me) => {
        expect(me.body.role).toBe("admin");
      });
  });

  it("管理员可合法降级另一名管理员；被降级者令牌吊销且立即失去管理权限", async () => {
    const { app, admin } = await buildAuthedWorld();
    const second = await createAdmin(app, admin.token, "second.admin", "second-password-123");

    const res = await request(app)
      .patch(`/api/users/${second.user.id}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "user" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: second.user.id, role: "user" });

    // 目标账号旧令牌被吊销；重新登录后仅为普通用户。
    await request(app).get("/api/me").set("Authorization", `Bearer ${second.token}`).expect(401);
    const secondAsUser = await login(app, "second.admin", "second-password-123");
    expect(secondAsUser.user.role).toBe("user");
    await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${secondAsUser.token}`)
      .expect(403);

    // 操作者仍是管理员且令牌未被误吊销。
    const accounts = await listAccounts(app, admin.token);
    expect(roleOf(accounts, admin.user.id)).toBe("admin");
    expect(accounts.filter((account) => account.role === "admin")).toHaveLength(1);
  });

  it("最后一名管理员自降返回 400（自降保护优先）且令牌仍有效", async () => {
    const { app, admin } = await buildAuthedWorld();

    const res = await request(app)
      .patch(`/api/users/${admin.user.id}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "user" });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe("不能将自己降为普通用户。");
    const accounts = await listAccounts(app, admin.token);
    expect(roleOf(accounts, admin.user.id)).toBe("admin");
    expect(accounts.filter((account) => account.role === "admin")).toHaveLength(1);
  });

  it("普通用户不能改自己或他人的角色，均 403 且角色不变", async () => {
    const { app, admin } = await buildAuthedWorld();
    const alice = await createUser(app, admin.token, "alice", "alice-password-123");

    await request(app)
      .patch(`/api/users/${alice.user.id}/role`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ role: "user" })
      .expect(403);
    await request(app)
      .patch(`/api/users/${admin.user.id}/role`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ role: "user" })
      .expect(403);
    await request(app)
      .patch(`/api/users/${alice.user.id}/role`)
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ role: "admin" })
      .expect(403);

    const accounts = await listAccounts(app, admin.token);
    expect(roleOf(accounts, alice.user.id)).toBe("user");
    expect(roleOf(accounts, admin.user.id)).toBe("admin");
  });

  it("本人 admin->admin 成功变更按既有规则吊销目标令牌", async () => {
    const { app, admin } = await buildAuthedWorld();

    const res = await request(app)
      .patch(`/api/users/${admin.user.id}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "admin" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: admin.user.id, role: "admin" });
    // 既有行为：任何成功的角色变更都吊销目标账号全部令牌，包括本人。
    await request(app).get("/api/me").set("Authorization", `Bearer ${admin.token}`).expect(401);
    await login(app, "admin", "admin-password-123");
  });

  it("自降拒绝审计只含操作者 UUID 与原因分类，不含用户名/密码", async () => {
    const { app, admin } = await buildAuthedWorld();
    await createAdmin(app, admin.token, "second.admin", "second-password-123");
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    try {
      await request(app)
        .patch(`/api/users/${admin.user.id}/role`)
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ role: "user" })
        .expect(400);

      const output = warn.mock.calls.map((call) => call.join(" ")).join("\n");
      expect(output).toContain(`operator=${admin.user.id}`);
      expect(output).toContain("reason=self-demotion");
      expect(output).not.toContain("second.admin");
      expect(output).not.toContain("admin-password-123");
      expect(output).not.toContain("second-password-123");
    } finally {
      warn.mockRestore();
    }
  });
});
