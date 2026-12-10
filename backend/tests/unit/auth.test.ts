import { describe, expect, it } from "vitest";
import { createAuthService } from "../../src/services/auth/auth.service.js";
import { createUserStore } from "../../src/services/auth/user.store.js";
import {
  hashPassword,
  isValidPassword,
  verifyPassword,
} from "../../src/services/crypto/password.js";
import { TEST_KEY, makeTempDir } from "../helpers.js";

describe("口令哈希（scrypt + 盐）", () => {
  it("同一口令两次派生得到不同盐，返回不同哈希", async () => {
    const a = await hashPassword("secret-password");
    const b = await hashPassword("secret-password");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^scrypt\$\d+\$\d+\$\d+\$/);
  });

  it("正确口令可验证通过，错误口令被拒绝", async () => {
    const hash = await hashPassword("correct-horse");
    await expect(verifyPassword("correct-horse", hash)).resolves.toBe(true);
    await expect(verifyPassword("wrong-horse", hash)).resolves.toBe(false);
  });

  it("畸形哈希一律返回 false（不抛异常）", async () => {
    await expect(verifyPassword("x", "")).resolves.toBe(false);
    await expect(verifyPassword("x", "not-a-hash")).resolves.toBe(false);
    await expect(verifyPassword("x", "scrypt$32768$8$1$bad$bad")).resolves.toBe(false);
  });

  it("口令长度合规校验", () => {
    expect(isValidPassword("12345678")).toBe(true);
    expect(isValidPassword("a".repeat(128))).toBe(true);
    expect(isValidPassword("1234567")).toBe(false);
    expect(isValidPassword("a".repeat(129))).toBe(false);
  });
});

describe("认证服务令牌生命周期", () => {
  it("登录签发令牌可通过校验，登出后失效；吊销某用户全部令牌", async () => {
    const store = createUserStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
    const auth = createAuthService({ userStore: store });

    const passwordHash = await hashPassword("user-password-123");
    const user = await store.create({ username: "alice", passwordHash });

    const login = await auth.login("alice", "user-password-123");
    expect(login).not.toBeNull();
    if (!login) return;
    expect(login.user.id).toBe(user.id);

    await expect(auth.getUserByToken(login.token)).resolves.toMatchObject({ id: user.id });

    auth.logout(login.token);
    await expect(auth.getUserByToken(login.token)).resolves.toBeNull();
  });

  it("错误密码不签发令牌；不区分用户名/密码哪个错", async () => {
    const store = createUserStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
    const auth = createAuthService({ userStore: store });
    const passwordHash = await hashPassword("user-password-123");
    await store.create({ username: "alice", passwordHash });

    await expect(auth.login("alice", "wrong-password")).resolves.toBeNull();
    await expect(auth.login("nobody", "user-password-123")).resolves.toBeNull();
  });

  it("改密后吊销该用户全部令牌", async () => {
    const store = createUserStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
    const auth = createAuthService({ userStore: store });
    const passwordHash = await hashPassword("old-password-123");
    const user = await store.create({ username: "alice", passwordHash });

    const login1 = await auth.login("alice", "old-password-123");
    const login2 = await auth.login("alice", "old-password-123");
    expect(login1).not.toBeNull();
    expect(login2).not.toBeNull();
    if (!login1 || !login2) return;

    const result = await auth.changePassword(user.id, "old-password-123", "new-password-123");
    expect(result).toEqual({ ok: true });

    await expect(auth.getUserByToken(login1.token)).resolves.toBeNull();
    await expect(auth.getUserByToken(login2.token)).resolves.toBeNull();

    // 新密码可登录、旧密码被拒。
    await expect(auth.login("alice", "old-password-123")).resolves.toBeNull();
    const relogin = await auth.login("alice", "new-password-123");
    expect(relogin).not.toBeNull();
  });
});
