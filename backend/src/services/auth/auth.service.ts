import { randomBytes } from "node:crypto";
import type { User } from "../../domain/types.js";
import { hashPassword, verifyPassword } from "../crypto/password.js";
import type { UserStore } from "./user.store.js";

const TOKEN_BYTES = 32;
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 天（重启即整体失效，见 research.md R2）。

interface TokenRecord {
  userId: string;
  expiresAt: number;
}

/** 对外暴露的用户视图：绝不包含 passwordHash。 */
export interface PublicUser {
  id: string;
  username: string;
  role: User["role"];
}

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, username: user.username, role: user.role };
}

export type ChangePasswordResult =
  | { ok: true }
  | { ok: false; reason: "invalid-current" | "user-not-found" };

export interface AuthService {
  login(username: string, password: string): Promise<{ token: string; user: User } | null>;
  logout(token: string): void;
  changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<ChangePasswordResult>;
  getUserByToken(token: string): Promise<User | null>;
  revokeUserTokens(userId: string): void;
}

/**
 * 认证服务：不透明 Bearer 令牌存于服务端内存 Map（token → userId + 过期时间），
 * 可即时吊销——登出删令牌、改密/重置密码/降级时吊销该用户全部令牌（research.md R2）。
 */
export function createAuthService(opts: { userStore: UserStore }): AuthService {
  const userStore = opts.userStore;
  const tokens = new Map<string, TokenRecord>();

  function issueToken(userId: string): string {
    const token = randomBytes(TOKEN_BYTES).toString("base64url");
    tokens.set(token, { userId, expiresAt: Date.now() + TOKEN_TTL_MS });
    return token;
  }

  function revokeUserTokens(userId: string): void {
    for (const [token, record] of tokens) {
      if (record.userId === userId) tokens.delete(token);
    }
  }

  return {
    async login(username, password) {
      const user = await userStore.findByUsername(username);
      if (!user) return null;
      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) return null;
      const token = issueToken(user.id);
      return { token, user };
    },

    logout(token) {
      tokens.delete(token);
    },

    async changePassword(userId, currentPassword, newPassword) {
      const user = await userStore.getById(userId);
      if (!user) return { ok: false, reason: "user-not-found" };
      const ok = await verifyPassword(currentPassword, user.passwordHash);
      if (!ok) return { ok: false, reason: "invalid-current" };
      const newHash = await hashPassword(newPassword);
      await userStore.setPassword(userId, newHash);
      revokeUserTokens(userId);
      return { ok: true };
    },

    async getUserByToken(token) {
      const record = tokens.get(token);
      if (!record) return null;
      if (Date.now() > record.expiresAt) {
        tokens.delete(token);
        return null;
      }
      // 每次查库，使角色变更即时生效。
      return userStore.getById(record.userId);
    },

    revokeUserTokens,
  };
}
