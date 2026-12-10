import { Router } from "express";
import type { Role, User } from "../domain/types.js";
import type { AuthService } from "../services/auth/auth.service.js";
import type { UserStore } from "../services/auth/user.store.js";
import { UsernameExistsError, isValidUsername } from "../services/auth/user.store.js";
import { hashPassword, isValidPassword } from "../services/crypto/password.js";
import { logger } from "../services/logging.js";
import { getCurrentUser, requireAdmin, requireAuth } from "./auth.middleware.js";
import { badRequest, conflict, notFound, validationError } from "./errors.js";

export interface UsersRouteDeps {
  authService: AuthService;
  userStore: UserStore;
}

/** 管理视图：含时间戳，但绝不包含 passwordHash。 */
function toAccountView(user: User): {
  id: string;
  username: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
} {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function readString(body: unknown, key: string): string {
  if (body && typeof body === "object") {
    const value = (body as Record<string, unknown>)[key];
    return typeof value === "string" ? value : "";
  }
  return "";
}

export function createUsersRouter(deps: UsersRouteDeps): Router {
  const router = Router();
  const requireUser = requireAuth(deps.authService);

  // /users 系列仅管理员可访问（作用域限定到 /users，避免泄漏到其它 /api 路由）。
  router.use("/users", requireUser, requireAdmin);

  router.get("/users", async (_req, res, next) => {
    try {
      const users = await deps.userStore.list();
      res.json({ users: users.map(toAccountView) });
    } catch (err) {
      next(err);
    }
  });

  router.post("/users", async (req, res, next) => {
    try {
      const username = readString(req.body, "username");
      const password = readString(req.body, "password");
      if (!isValidUsername(username)) {
        return next(validationError("用户名不合法：3–64 位字母/数字/点/下划线/连字符。"));
      }
      if (!isValidPassword(password)) {
        return next(validationError("初始密码长度需在 8–128 位之间。"));
      }
      const passwordHash = await hashPassword(password);
      const user = await deps.userStore.create({ username, passwordHash, role: "user" });
      logger.info(`创建用户：id=${user.id}`);
      res.status(201).json(toAccountView(user));
    } catch (err) {
      if (err instanceof UsernameExistsError) return next(conflict("用户名已存在。"));
      next(err);
    }
  });

  router.patch("/users/:id/role", async (req, res, next) => {
    try {
      const operator = getCurrentUser(res);
      const role = readString(req.body, "role");
      if (role !== "admin" && role !== "user") {
        return next(validationError("角色必须是 admin 或 user。"));
      }
      const target = await deps.userStore.getById(req.params.id);
      if (!target) return next(notFound("用户不存在。"));

      if (target.role === "admin" && role === "user") {
        const admins = (await deps.userStore.list()).filter((user) => user.role === "admin");
        if (admins.length <= 1) {
          return next(badRequest("不能撤销最后一名管理员。"));
        }
      }

      const updated = await deps.userStore.setRole(target.id, role as Role);
      // 角色变更即时生效；撤销管理员/变更角色均吊销该用户全部令牌（data-model 会话规则）。
      deps.authService.revokeUserTokens(target.id);
      logger.info(`权限变更：operator=${operator.id} target=${target.id} role=${role}`);
      res.json(toAccountView(updated));
    } catch (err) {
      next(err);
    }
  });

  router.post("/users/:id/reset-password", async (req, res, next) => {
    try {
      const operator = getCurrentUser(res);
      const newPassword = readString(req.body, "newPassword");
      if (!isValidPassword(newPassword)) {
        return next(validationError("新密码长度需在 8–128 位之间。"));
      }
      const target = await deps.userStore.getById(req.params.id);
      if (!target) return next(notFound("用户不存在。"));

      const passwordHash = await hashPassword(newPassword);
      await deps.userStore.resetPassword(target.id, passwordHash);
      deps.authService.revokeUserTokens(target.id);
      logger.info(`重置密码：operator=${operator.id} target=${target.id}`);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
