import type { NextFunction, Request, Response } from "express";
import type { User } from "../domain/types.js";
import type { AuthService } from "../services/auth/auth.service.js";
import { logger } from "../services/logging.js";
import { forbidden, unauthorized } from "./errors.js";

const BEARER_RE = /^Bearer\s+(.+)$/i;

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = BEARER_RE.exec(header);
  return match ? (match[1] as string).trim() : null;
}

/**
 * 解析 `Authorization: Bearer <token>` 得到当前用户并挂到 `res.locals.user`；
 * 未登录/令牌失效统一返回 401（不泄露资源存在性）。
 */
export function requireAuth(authService: AuthService) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractToken(req);
      if (!token) {
        next(unauthorized("请先登录。"));
        return;
      }
      const user = await authService.getUserByToken(token);
      if (!user) {
        next(unauthorized("登录状态已失效，请重新登录。"));
        return;
      }
      res.locals.user = user;
      res.locals.token = token;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** 叠加管理员校验（须置于 `requireAuth` 之后）。 */
export function requireAdmin(_req: Request, res: Response, next: NextFunction): void {
  const user = res.locals.user as User | undefined;
  if (!user || user.role !== "admin") {
    // FR-008：越权拒绝可诊断，但只记录认证用户 UUID 与原因分类，
    // 绝不记录用户名、口令、请求体或资源内容。匿名请求无认证用户，不记录。
    if (user) logger.warn(`管理员接口拒绝：operator=${user.id} reason=forbidden`);
    next(forbidden("需要管理员权限。"));
    return;
  }
  next();
}

/** 读取 `requireAuth` 挂载的当前用户。 */
export function getCurrentUser(res: Response): User {
  return res.locals.user as User;
}

/** 读取当前请求使用的 Bearer 令牌（用于登出吊销）。 */
export function getCurrentToken(res: Response): string {
  return res.locals.token as string;
}
