/**
 * Privacy-safe logger (宪法 IV): never log plaintext PII or itinerary fields.
 *
 * The logger only accepts explicit, non-sensitive message strings and a
 * name/level; the callers are responsible for not passing itinerary content.
 */

type Level = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const threshold: Level = (process.env.LOG_LEVEL as Level) || "info";

function shouldLog(level: Level): boolean {
  return LEVEL_ORDER[level] >= LEVEL_ORDER[threshold];
}

function emit(level: Level, scope: string, message: string): void {
  if (!shouldLog(level)) return;
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] [${scope}] ${message}`;
  if (level === "error" || level === "warn") {
    process.stderr.write(line + "\n");
  } else {
    process.stdout.write(line + "\n");
  }
}

export function createLogger(scope: string) {
  return {
    debug: (message: string) => emit("debug", scope, message),
    info: (message: string) => emit("info", scope, message),
    warn: (message: string) => emit("warn", scope, message),
    error: (message: string) => emit("error", scope, message),
  };
}

export type Logger = ReturnType<typeof createLogger>;

export const logger = createLogger("travel-assistant");