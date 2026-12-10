import { Router } from "express";
import type { AuthService } from "../services/auth/auth.service.js";
import { toPublicUser } from "../services/auth/auth.service.js";
import type { UserStore } from "../services/auth/user.store.js";
import { isValidPassword } from "../services/crypto/password.js";
import { getCurrentToken, getCurrentUser, requireAuth } from "./auth.middleware.js";
import { unauthorized, validationError } from "./errors.js";

export interface AuthRouteDeps {
  authService: AuthService;
  userStore: UserStore;
}

function readString(body: unknown, key: string): string {
  if (body && typeof body === "object") {
    const value = (body as Record<string, unknown>)[key];
    return typeof value === "string" ? value : "";
  }
  return "";
}

export function createAuthRouter(deps: AuthRouteDeps): Router {
  const router = Router();
  const requireUser = requireAuth(deps.authService);

  router.post("/auth/login", async (req, res, next) => {
    try {
      const username = readString(req.body, "username");
      const password = readString(req.body, "password");
      if (!username.trim() || !password) {
        return next(validationError("用户名与密码不能为空。"));
      }
      const result = await deps.authService.login(username, password);
      if (!result) {
        // 通用提示：不区分「用户名不存在 / 密码错误」。
        return next(unauthorized("用户名或密码错误。"));
      }
      res.json({ token: result.token, user: toPublicUser(result.user) });
    } catch (err) {
      next(err);
    }
  });

  router.get("/me", requireUser, (_req, res) => {
    res.json(toPublicUser(getCurrentUser(res)));
  });

  router.post("/auth/logout", requireUser, (_req, res) => {
    deps.authService.logout(getCurrentToken(res));
    res.status(204).end();
  });

  router.post("/auth/change-password", requireUser, async (req, res, next) => {
    try {
      const user = getCurrentUser(res);
      const currentPassword = readString(req.body, "currentPassword");
      const newPassword = readString(req.body, "newPassword");
      if (!currentPassword) {
        return next(validationError("当前密码不能为空。"));
      }
      if (!isValidPassword(newPassword)) {
        return next(validationError("新密码长度需在 8–128 位之间。"));
      }
      const result = await deps.authService.changePassword(user.id, currentPassword, newPassword);
      if (!result.ok) {
        if (result.reason === "user-not-found")
          return next(unauthorized("登录状态已失效，请重新登录。"));
        return next(unauthorized("当前密码错误。"));
      }
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
