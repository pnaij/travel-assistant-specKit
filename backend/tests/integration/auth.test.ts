import request from "supertest";
import { describe, expect, it } from "vitest";
import { DEFAULT_ADMIN, buildAuthedWorld, createUser } from "./auth-world.js";

describe("集成（US1）：账号创建与登录", () => {
  it("首位管理员引导登录成功，返回 admin 角色", async () => {
    const { admin } = await buildAuthedWorld();
    expect(admin.user.role).toBe("admin");
    expect(admin.token).toBeTruthy();
  });

  it("登录成功 / 错误密码 401 通用提示 / 参数校验 400", async () => {
    const { app } = await buildAuthedWorld();

    const ok = await request(app)
      .post("/api/auth/login")
      .send({ username: DEFAULT_ADMIN.username, password: DEFAULT_ADMIN.password });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe("admin");

    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ username: DEFAULT_ADMIN.username, password: "wrong-password-123" });
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe("UNAUTHORIZED");
    // 通用提示：不区分「用户名不存在 / 密码错误」。
    expect(wrong.body.error.message).toContain("用户名或密码");

    const empty = await request(app).post("/api/auth/login").send({ username: "", password: "" });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("管理员建号 201（不含密码字段）；重复用户名 409", async () => {
    const { app, admin } = await buildAuthedWorld();

    const created = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "alice", password: "alice-password-123" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ username: "alice", role: "user" });
    expect(created.body).not.toHaveProperty("password");
    expect(created.body).not.toHaveProperty("passwordHash");

    const duplicate = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ username: "Alice", password: "alice-password-123" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("CONFLICT");
  });

  it("普通用户无自助注册：POST /users 返回 403", async () => {
    const { app, admin } = await buildAuthedWorld();
    const alice = await createUser(app, admin.token, "alice", "alice-password-123");

    const res = await request(app)
      .post("/api/users")
      .set("Authorization", `Bearer ${alice.token}`)
      .send({ username: "bob", password: "bob-password-123" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("未登录访问受保护接口返回 401", async () => {
    const { app } = await buildAuthedWorld();
    const res = await request(app).get("/api/itineraries");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });
});
