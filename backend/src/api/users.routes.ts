import { Router } from "express";
import type { Role, User } from "../domain/types.js";
import type { AuthService } from "../services/auth/auth.service.js";
import type { UserStore } from "../services/auth/user.store.js";
import { hashPassword, isValidPassword } from "../services/crypto/password.js";
import { logger } from "../services/logging.js";
import {
  AccountForbiddenError,
  type AccountService,
  AccountTargetNotFoundError,
  AccountUsernameExistsError,
  InvalidPasswordError,
  InvalidRoleError,
  InvalidUsernameError,
  LastAdminError,
  SelfDemotionError,
} from "../services/users/account.service.js";
import { getCurrentUser, requireAdmin, requireAuth } from "./auth.middleware.js";
import { badRequest, conflict, forbidden, notFound, validationError } from "./errors.js";

export interface UsersRouteDeps {
  authService: AuthService;
  userStore: UserStore;
  accountService: AccountService;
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

/** 角色原样透传给服务：undefined 表示缺省，其余非法值由服务拒绝。 */
function readRawRole(body: unknown): Role | undefined {
  if (body && typeof body === "object") {
    return (body as Record<string, unknown>).role as Role | undefined;
  }
  return undefined;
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
      const user = await deps.accountService.create(getCurrentUser(res), {
        username: readString(req.body, "username"),
        password: readString(req.body, "password"),
        role: readRawRole(req.body),
      });
      res.status(201).json(toAccountView(user));
    } catch (err) {
      if (err instanceof AccountForbiddenError) return next(forbidden(err.message));
      if (
        err instanceof InvalidUsernameError ||
        err instanceof InvalidPasswordError ||
        err instanceof InvalidRoleError
      ) {
        return next(validationError(err.message));
      }
      if (err instanceof AccountUsernameExistsError) return next(conflict(err.message));
      next(err);
    }
  });

  router.patch("/users/:id/role", async (req, res, next) => {
    try {
      const role = readString(req.body, "role");
      if (role !== "admin" && role !== "user") {
        return next(validationError("角色必须是 admin 或 user。"));
      }

      // 权限、本人降权、最后管理员与写入均由服务在同一仓库临界区完成；
      // 路由只映射领域错误并输出脱敏账号视图。
      const updated = await deps.accountService.setRole(getCurrentUser(res), req.params.id, role);
      res.json(toAccountView(updated));
    } catch (err) {
      if (err instanceof AccountForbiddenError) return next(forbidden(err.message));
      if (err instanceof AccountTargetNotFoundError) return next(notFound(err.message));
      if (err instanceof SelfDemotionError || err instanceof LastAdminError) {
        return next(badRequest(err.message));
      }
      if (err instanceof InvalidRoleError) return next(validationError(err.message));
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
