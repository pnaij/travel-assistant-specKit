import type { NextFunction, Request, Response } from "express";
import { logger } from "../services/logging.js";

export type ErrorCode =
  | "BAD_REQUEST"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "CONFLICT"
  | "EXTERNAL_SERVICE_ERROR"
  | "ENCRYPTION_ERROR"
  | "INTERNAL_ERROR";

/** Application error carrying a stable machine-readable `code` and an HTTP status. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  /** User-safe message; must never contain plaintext PII. */
  readonly safeMessage: string;

  constructor(opts: {
    code: ErrorCode;
    status: number;
    message: string;
    safeMessage?: string;
    cause?: unknown;
  }) {
    super(opts.message, { cause: opts.cause });
    this.name = "AppError";
    this.code = opts.code;
    this.status = opts.status;
    this.safeMessage = opts.safeMessage ?? opts.message;
  }
}

export function badRequest(message: string): AppError {
  return new AppError({ code: "BAD_REQUEST", status: 400, message });
}

export function validationError(message: string): AppError {
  return new AppError({ code: "VALIDATION_ERROR", status: 400, message });
}

export function unauthorized(message: string): AppError {
  return new AppError({ code: "UNAUTHORIZED", status: 401, message });
}

export function forbidden(message: string): AppError {
  return new AppError({ code: "FORBIDDEN", status: 403, message });
}

export function conflict(message: string): AppError {
  return new AppError({ code: "CONFLICT", status: 409, message });
}

export function notFound(message: string): AppError {
  return new AppError({ code: "NOT_FOUND", status: 404, message });
}

/**
 * Unified Express error handler. Returns the contract shape
 * `{ "error": { "code": string, "message": string } }` and logs the technical
 * detail server-side without leaking PII to clients or logs.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.safeMessage } });
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  logger.error(`未处理异常: ${message}`);
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "服务内部错误，请稍后重试。" },
  });
}
