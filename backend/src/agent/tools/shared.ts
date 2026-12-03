import type { AgentToolResult } from "@earendil-works/pi-agent-core";

/** Build a successful tool result whose model-facing content is JSON. */
export function jsonResult(details: unknown): AgentToolResult<any> {
  return {
    content: [{ type: "text", text: JSON.stringify(details) }],
    details,
  };
}

/** Build a failed tool result (isError) that does not throw and never logs PII. */
export function errorResult(message: string, extra?: unknown): AgentToolResult<any> {
  const details: unknown = extra === undefined ? { error: message } : { error: message, ...(extra as object) };
  return {
    content: [{ type: "text", text: JSON.stringify(details) }],
    details,
    isError: true,
  };
}

export function describeError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}