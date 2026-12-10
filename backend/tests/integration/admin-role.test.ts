import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildAuthedWorld, createUser, login } from "./auth-world.js";

describe("集成（US4）：管理员手动分配权限", () => {
  it("授予/撤销管理员角色即时生效、普通用户越权 403、最后一名管理员保护", async () => {
    const { app, admin } = await buildAuthedWorld();
    const alice = await createUser(app, admin.token, "alice", "alice-password-123");

    // 普通用户访问 /users → 403。
    await request(app).get("/api/users").set("Authorization", `Bearer ${alice.token}`).expect(403);

    // 升为管理员。
    const promote = await request(app)
      .patch(`/api/users/${alice.user.id}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "admin" });
    expect(promote.status).toBe(200);
    expect(promote.body.role).toBe("admin");

    // 角色变更吊销了 alice 的旧令牌，须重新登录；新角色即时生效。
    const aliceAsAdmin = await login(app, "alice", "alice-password-123");
    await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${aliceAsAdmin.token}`)
      .expect(200);

    // 降回普通用户。
    const demote = await request(app)
      .patch(`/api/users/${alice.user.id}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "user" });
    expect(demote.status).toBe(200);

    // 降级后立即失去管理权限。
    const aliceAsUser = await login(app, "alice", "alice-password-123");
    await request(app)
      .get("/api/users")
      .set("Authorization", `Bearer ${aliceAsUser.token}`)
      .expect(403);

    // 不能撤销最后一名管理员。
    await request(app)
      .patch(`/api/users/${admin.user.id}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "user" })
      .expect(400);
  });

  it("管理员可重置他人密码，重置后该用户旧令牌失效、新密码可用", async () => {
    const { app, admin } = await buildAuthedWorld();
    const alice = await createUser(app, admin.token, "alice", "alice-password-123");

    await request(app)
      .post(`/api/users/${alice.user.id}/reset-password`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ newPassword: "reset-password-123" })
      .expect(204);

    // 旧密码登录失败。
    await request(app)
      .post("/api/auth/login")
      .send({ username: "alice", password: "alice-password-123" })
      .expect(401);
    // 旧令牌失效。
    await request(app).get("/api/me").set("Authorization", `Bearer ${alice.token}`).expect(401);
    // 新密码可用。
    await request(app)
      .post("/api/auth/login")
      .send({ username: "alice", password: "reset-password-123" })
      .expect(200);
  });
});
