import type {
  AssistantMessage,
  Context,
  FetchFunction,
  TextContent,
  UserMessage,
} from "@earendil-works/pi-ai";
import type { ConversationMessage } from "../../domain/types.js";
import { buildModels } from "../llm/models.js";

/** 标题任务模型预算（plan R5）：8 秒超时、最多两次重试、单次重试等待上限 1 秒。 */
export const TITLE_TIMEOUT_MS = 8_000;
export const TITLE_MAX_RETRIES = 2;
export const TITLE_MAX_RETRY_DELAY_MS = 1_000;
/** 自动标题上限（Unicode 码点）；人工标题上限由路由层按 60 校验。 */
export const TITLE_MAX_CODE_POINTS = 24;

const TITLE_SYSTEM_PROMPT = [
  "你是会话标题生成器。",
  "只根据下面用户提供的会话消息，用不超过 24 个 Unicode 码点概括主题。",
  "只输出标题文本：不要引号、解释、句号或换行，不要调用任何工具。",
].join("\n");

const TITLE_FAILURE_MESSAGE = "标题生成失败。";

/** 供后续 TitleService 注入的标题生成契约（data-model.md）。 */
export interface TitleGenerator {
  generateTitle(input: {
    messages: ConversationMessage[];
    signal: AbortSignal;
  }): Promise<string>;
}

export interface PiTitleGeneratorOptions {
  /** 测试注入 fake fetch；生产保持全局 fetch。 */
  fetch?: FetchFunction;
}

const QUOTE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['"', '"'],
  ["'", "'"],
  ["“", "”"],
  ["‘", "’"],
  ["「", "」"],
  ["『", "』"],
  ["`", "`"],
];

/** 去换行/首尾空白/成对首尾引号，并按 Unicode 码点截到 24。 */
export function normalizeTitle(raw: string): string {
  let title = raw.replace(/[\r\n]+/g, "").trim();

  let stripped = true;
  while (stripped) {
    stripped = false;
    for (const [open, close] of QUOTE_PAIRS) {
      if (
        title.length >= open.length + close.length &&
        title.startsWith(open) &&
        title.endsWith(close)
      ) {
        title = title.slice(open.length, title.length - close.length).trim();
        stripped = true;
      }
    }
  }

  const codePoints = Array.from(title);
  if (codePoints.length > TITLE_MAX_CODE_POINTS) {
    title = codePoints.slice(0, TITLE_MAX_CODE_POINTS).join("").trim();
  }
  return title;
}

function toContext(messages: ConversationMessage[]): Context {
  const transcript: UserMessage[] = messages.map((message) => {
    const timestamp = Date.parse(message.ts);
    return {
      role: "user",
      content: `${message.role === "user" ? "用户" : "助手"}：${message.text}`,
      timestamp: Number.isNaN(timestamp) ? Date.now() : timestamp,
    };
  });
  return { systemPrompt: TITLE_SYSTEM_PROMPT, messages: transcript };
}

function textOf(assistant: AssistantMessage): string {
  return assistant.content
    .filter((block): block is TextContent => block.type === "text")
    .map((block) => block.text)
    .join("");
}

/**
 * Pi 标题生成器：唯一模型通道为 buildModels() + models.completeSimple()。
 * 只提取正常停止（stopReason=stop）的文本 block；错误/空文本/length/toolUse
 * 一律以通用错误拒绝，绝不把模型原文或错误正文写入日志或返回值。
 */
export function createPiTitleGenerator(opts: PiTitleGeneratorOptions = {}): TitleGenerator {
  const { models, model } = buildModels();

  return {
    async generateTitle({ messages, signal }) {
      const assistant = await models.completeSimple(model, toContext(messages), {
        signal,
        timeoutMs: TITLE_TIMEOUT_MS,
        maxRetries: TITLE_MAX_RETRIES,
        maxRetryDelayMs: TITLE_MAX_RETRY_DELAY_MS,
        ...(opts.fetch ? { fetch: opts.fetch } : {}),
      });

      if (assistant.stopReason !== "stop" || assistant.errorMessage) {
        throw new Error(TITLE_FAILURE_MESSAGE);
      }

      const title = normalizeTitle(textOf(assistant));
      if (!title) throw new Error(TITLE_FAILURE_MESSAGE);
      return title;
    },
  };
}
