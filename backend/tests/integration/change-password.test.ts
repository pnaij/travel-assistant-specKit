import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildAuthedWorld, createUser, login } from "./auth-world.js";

describe("集成（US3）：修改自己的密码", () => {
  it("改密后旧密码失效、新密码可登录、旧令牌全部吊销", async () => {
    const { app, admin } = await buildAuthedWorld();
    const alice = await createUser(app, admin.token, "alice", "alice-password-123");
    // 第二枚登录态，用于验证「改密前签发的全部旧令牌均失效」。
    const second = await login(app, "alice", "alice-password-123");

    const res = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ currentPassword: "alice-password-123", newPassword: "new-password-123" });
    expect(res.status).toBe(204);

    // 旧密码登录失败，新密码登录成功。
    await request(app)
      .post("/api/auth/login")
      .send({ username: "alice", password: "alice-password-123" })
      .expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ username: "alice", password: "new-password-123" })
      .expect(200);

    // 当前令牌与另一枚旧令牌均失效。
    await request(app).get("/api/me").set("Authorization", `Bearer ${alice.token}`).expect(401);
    await request(app).get("/api/me").set("Authorization", `Bearer ${second.token}`).expect(401);
  });

  it("当前密码错误被拒；新密码不合规被拒", async () => {
    const { app, admin } = await buildAuthedWorld();
    const alice = await createUser(app, admin.token, "alice", "alice-password-123");

    const wrongCurrent = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ currentPassword: "wrong-password-123", newPassword: "new-password-123" });
    expect(wrongCurrent.status).toBe(401);

    const shortNew = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ currentPassword: "alice-password-123", newPassword: "short" });
    expect(shortNew.status).toBe(400);
    expect(shortNew.body.error.code).toBe("VALIDATION_ERROR");
  });
});
