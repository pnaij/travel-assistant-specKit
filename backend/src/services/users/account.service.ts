import { randomUUID } from "node:crypto";
import type { Role, User } from "../../domain/types.js";
import { isValidUsername, normalizeUsername } from "../auth/user.store.js";
import type { UserStore } from "../auth/user.store.js";
import { hashPassword, isValidPassword } from "../crypto/password.js";
import { logger } from "../logging.js";

/** 非管理员调用账号管理能力（路由映射为 403）。 */
export class AccountForbiddenError extends Error {
  constructor() {
    super("需要管理员权限。");
    this.name = "AccountForbiddenError";
  }
}

/** 用户名不满足 3–64 位 Unicode 字母/数字/点/下划线/连字符（路由映射为 400）。 */
export class InvalidUsernameError extends Error {
  constructor() {
    super("用户名不合法：3–64 位字母/数字/点/下划线/连字符。");
    this.name = "InvalidUsernameError";
  }
}

/** 口令长度不在 8–128 位（路由映射为 400）。 */
export class InvalidPasswordError extends Error {
  constructor() {
    super("初始密码长度需在 8–128 位之间。");
    this.name = "InvalidPasswordError";
  }
}

/** 角色不是精确的 admin/user（路由映射为 400）。 */
export class InvalidRoleError extends Error {
  constructor() {
    super("角色必须是 admin 或 user。");
    this.name = "InvalidRoleError";
  }
}

/** 规范化用户名已被占用（路由映射为 409）。 */
export class AccountUsernameExistsError extends Error {
  constructor() {
    super("用户名已存在。");
    this.name = "AccountUsernameExistsError";
  }
}

/** 目标账号不存在（路由映射为 404）。 */
export class AccountTargetNotFoundError extends Error {
  constructor() {
    super("用户不存在。");
    this.name = "AccountTargetNotFoundError";
  }
}

/** 管理员试图把本人降为普通用户（路由映射为 400，即使还有其他管理员）。 */
export class SelfDemotionError extends Error {
  constructor() {
    super("不能将自己降为普通用户。");
    this.name = "SelfDemotionError";
  }
}

/** 变更会撤销最后一名管理员（路由映射为 400；与写入在同一临界区判断）。 */
export class LastAdminError extends Error {
  constructor() {
    super("不能撤销最后一名管理员。");
    this.name = "LastAdminError";
  }
}

export interface CreateAccountInput {
  username: string;
  password: string;
  /** 缺省为 "user"；其余任何值（含 null）都视为非法。 */
  role?: Role;
}

export interface AccountService {
  create(operator: User, input: CreateAccountInput): Promise<User>;
  /**
   * 原子地修改目标角色：操作者权限、目标存在性、本人降权与最后管理员不变式
   * 全部在同一 UserStore.mutate 快照中判定，避免基于过期角色或旧列表越权。
   * 成功后吊销目标账号全部令牌；失败不得吊销任何令牌。
   */
  setRole(operator: User, targetId: string, role: Role): Promise<User>;
}

function auditReason(err: unknown): string {
  if (err instanceof AccountForbiddenError) return "forbidden";
  if (err instanceof InvalidUsernameError) return "invalid-username";
  if (err instanceof InvalidPasswordError) return "invalid-password";
  if (err instanceof InvalidRoleError) return "invalid-role";
  if (err instanceof AccountUsernameExistsError) return "username-exists";
  if (err instanceof AccountTargetNotFoundError) return "target-not-found";
  if (err instanceof SelfDemotionError) return "self-demotion";
  if (err instanceof LastAdminError) return "last-admin";
  return "internal";
}

/**
 * 账号业务服务：集中建号的权限判断、输入校验、口令哈希与原子写入。
 * 路由只负责认证、脱敏投影和领域错误到 HTTP 状态的映射。
 *
 * 审计只记录操作者/目标 UUID、角色与错误分类，不记录用户名、口令或散列。
 */
export function createAccountService(opts: {
  userStore: UserStore;
  /** 成功角色变更后吊销目标账号全部令牌；拒绝路径不得调用。 */
  revokeUserTokens: (userId: string) => void;
}): AccountService {
  const { userStore, revokeUserTokens } = opts;

  return {
    async create(operator, input) {
      try {
        if (operator.role !== "admin") throw new AccountForbiddenError();
        if (!isValidUsername(input.username)) throw new InvalidUsernameError();
        if (!isValidPassword(input.password)) throw new InvalidPasswordError();
        // 缺省仅认 undefined；null/其他类型一律非法，不能静默回退为 user。
        const role = input.role === undefined ? "user" : input.role;
        if (role !== "admin" && role !== "user") throw new InvalidRoleError();

        const username = normalizeUsername(input.username);
        const passwordHash = await hashPassword(input.password);
        const now = new Date().toISOString();
        const user: User = {
          id: randomUUID(),
          username,
          passwordHash,
          role,
          createdAt: now,
          updatedAt: now,
        };

        // 判重与写入在 UserStore.mutate 的同一临界区内完成：并发创建同一
        // 规范化用户名时，后执行者能看到先写入的记录，最多成功一次。
        const created = await userStore.mutate<User>(async (users) => {
          const exists = users.some(
            (existing) => normalizeUsername(existing.username) === username,
          );
          if (exists) throw new AccountUsernameExistsError();
          return { users: [...users, user], result: user };
        });

        logger.info(`建号成功：operator=${operator.id} target=${created.id} role=${created.role}`);
        return created;
      } catch (err) {
        logger.warn(`建号失败：operator=${operator.id} reason=${auditReason(err)}`);
        throw err;
      }
    },

    async setRole(operator, targetId, role) {
      try {
        if (role !== "admin" && role !== "user") throw new InvalidRoleError();

        const updated = await userStore.mutate<User>(async (users) => {
          // 操作者权限以本次临界区快照为准：令牌签发后被降级的管理员不能继续改角色。
          const operatorNow = users.find((user) => user.id === operator.id);
          if (!operatorNow || operatorNow.role !== "admin") throw new AccountForbiddenError();

          const index = users.findIndex((user) => user.id === targetId);
          const target = index >= 0 ? users[index] : undefined;
          if (!target) throw new AccountTargetNotFoundError();

          // 本人判断只比较不可变 User.id；即使规范化用户名相同也不是同一账号。
          if (operatorNow.id === target.id && role === "user") throw new SelfDemotionError();

          // 最后管理员保护与写入处于同一临界区，避免并发降级留下零管理员。
          if (target.role === "admin" && role === "user") {
            const adminCount = users.filter((user) => user.role === "admin").length;
            if (adminCount <= 1) throw new LastAdminError();
          }

          const nextUser: User = {
            ...target,
            role,
            updatedAt: new Date().toISOString(),
          };
          const nextUsers = [...users];
          nextUsers[index] = nextUser;
          return { users: nextUsers, result: nextUser };
        });

        // 成功持久化后才吊销目标令牌；自降拒绝等失败路径不会撤销本人令牌。
        revokeUserTokens(updated.id);
        logger.info(
          `权限变更成功：operator=${operator.id} target=${updated.id} role=${updated.role}`,
        );
        return updated;
      } catch (err) {
        logger.warn(`权限变更失败：operator=${operator.id} reason=${auditReason(err)}`);
        throw err;
      }
    },
  };
}
