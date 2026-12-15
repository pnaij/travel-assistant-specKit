import type { FetchFunction } from "@earendil-works/pi-ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationMessage } from "../../src/domain/types.js";
import { createPiTitleGenerator } from "../../src/services/conversations/pi-title-generator.js";

const MESSAGES: ConversationMessage[] = [
  { role: "user", text: "我想去北京玩三天", ts: "2026-01-01T00:00:00.000Z" },
  { role: "assistant", text: "好的，已为你规划行程", ts: "2026-01-01T00:00:01.000Z" },
];

const originalApiKey = process.env.DEEPSEEK_API_KEY;

beforeEach(() => {
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (originalApiKey === undefined) Reflect.deleteProperty(process.env, "DEEPSEEK_API_KEY");
  else process.env.DEEPSEEK_API_KEY = originalApiKey;
});

function sseResponse(
  deltas: Record<string, unknown>[],
  finishReason: string | null = "stop",
): Response {
  const chunks: string[] = [];
  for (const delta of deltas) {
    chunks.push(
      `data: ${JSON.stringify({
        id: "chatcmpl-test",
        object: "chat.completion.chunk",
        created: 0,
        model: "deepseek-flash",
        choices: [{ index: 0, delta, finish_reason: null }],
      })}\n\n`,
    );
  }
  if (finishReason !== null) {
    chunks.push(
      `data: ${JSON.stringify({
        id: "chatcmpl-test",
        object: "chat.completion.chunk",
        created: 0,
        model: "deepseek-flash",
        choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
      })}\n\n`,
    );
  }
  chunks.push("data: [DONE]\n\n");
  return new Response(chunks.join(""), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function textResponse(text: string, finishReason: string | null = "stop"): Response {
  return sseResponse([{ role: "assistant", content: text }], finishReason);
}

function errorResponse(
  status: number,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify({ error: { message, type: "invalid_request_error" } }), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

type FetchInput = Parameters<FetchFunction>[0];

interface FetchCall {
  url: string;
  init: RequestInit;
}

function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>): {
  fetch: FetchFunction;
  calls: FetchCall[];
} {
  const calls: FetchCall[] = [];
  const fn = vi.fn(async (input: FetchInput, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return handler(call.url, call.init);
  });
  return { fetch: fn as unknown as FetchFunction, calls };
}

function parseBody(call: FetchCall): {
  model: string;
  messages: { role: string; content: string }[];
  tools?: unknown;
  stream?: boolean;
} {
  return JSON.parse(String(call.init.body)) as {
    model: string;
    messages: { role: string; content: string }[];
    tools?: unknown;
    stream?: boolean;
  };
}

const signal = () => new AbortController().signal;

describe("Pi 标题生成器（唯一模型通道 + 输出清洗 + 超时重试）", () => {
  it("通过 buildModels/completeSimple 调用真实模型配置，上下文仅有标题指令与本人消息", async () => {
    const { fetch, calls } = fakeFetch(() => textResponse("北京三日游"));
    const generator = createPiTitleGenerator({ fetch });

    await expect(generator.generateTitle({ messages: MESSAGES, signal: signal() })).resolves.toBe(
      "北京三日游",
    );

    expect(calls).toHaveLength(1);
    const call = calls[0] as FetchCall;
    expect(call.url).toContain("deepseek");
    const body = parseBody(call);
    expect(body.model).toBeTruthy();
    expect(body.tools).toBeUndefined();
    expect(body.messages[0]?.role).toBe("system");
    expect(body.messages[0]?.content).toContain("标题");
    const conversationMessages = body.messages.filter((message) => message.role !== "system");
    expect(conversationMessages).toHaveLength(MESSAGES.length);
    const joined = conversationMessages.map((message) => message.content).join("\n");
    for (const message of MESSAGES) expect(joined).toContain(message.text);
    // 不得注入旅行工具或工具定义。
    const raw = JSON.stringify(body);
    expect(raw).not.toContain("amap");
    expect(raw).not.toContain("qweather");
    expect(raw).not.toContain("tool_call");
    expect(call.init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ["  北京三日游  ", "北京三日游"],
    ['"北京三日游"', "北京三日游"],
    ["“北京亲子游”", "北京亲子游"],
    ["「北京亲子游」", "北京亲子游"],
    ["北京\n亲子游\r\n", "北京亲子游"],
    ['  北京"亲子"游  ', '北京"亲子"游'],
  ])("清理输出引号/空白/换行：%j → %j", async (raw, expected) => {
    const { fetch } = fakeFetch(() => textResponse(raw));
    const generator = createPiTitleGenerator({ fetch });
    await expect(generator.generateTitle({ messages: MESSAGES, signal: signal() })).resolves.toBe(
      expected,
    );
  });

  it("超长标题按 Unicode 码点截到 24 个", async () => {
    const raw = "一二三四五六七八九十一二三四五六七八九十一二三四五六七八";
    const { fetch } = fakeFetch(() => textResponse(raw));
    const generator = createPiTitleGenerator({ fetch });
    const title = await generator.generateTitle({ messages: MESSAGES, signal: signal() });
    expect(Array.from(title)).toHaveLength(24);
    expect(title).toBe("一二三四五六七八九十一二三四五六七八九十一二三四");
  });

  it("emoji 也按码点而不是 UTF-16 单元截断", async () => {
    const { fetch } = fakeFetch(() => textResponse("🌍".repeat(30)));
    const generator = createPiTitleGenerator({ fetch });
    const title = await generator.generateTitle({ messages: MESSAGES, signal: signal() });
    expect(Array.from(title)).toHaveLength(24);
  });

  it("只取文本 block，忽略 thinking 内容", async () => {
    const { fetch } = fakeFetch(() =>
      sseResponse([
        { role: "assistant", reasoning_content: "内部思考不应成为标题" },
        { content: "北京三日游" },
      ]),
    );
    const generator = createPiTitleGenerator({ fetch });
    const title = await generator.generateTitle({ messages: MESSAGES, signal: signal() });
    expect(title).toBe("北京三日游");
    expect(title).not.toContain("内部思考");
  });

  it.each([
    ["空文本", textResponse("   ")],
    ["length 停止", textResponse("北京三日游", "length")],
    ["toolUse 停止", textResponse("北京三日游", "tool_calls")],
    ["errorMessage", textResponse("敏感模型原文", "content_filter")],
  ])("%s 一律 reject，错误与日志不包含模型原文", async (_label, response) => {
    const spies = [
      vi.spyOn(console, "log"),
      vi.spyOn(console, "info"),
      vi.spyOn(console, "warn"),
      vi.spyOn(console, "error"),
    ];
    const { fetch } = fakeFetch(() => response);
    const generator = createPiTitleGenerator({ fetch });

    const error = await generator
      .generateTitle({ messages: MESSAGES, signal: signal() })
      .then(() => null)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain("敏感模型原文");
    expect((error as Error).message).not.toContain("北京三日游");
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(logged).not.toContain("敏感模型原文");
    expect(logged).not.toContain("北京三日游");
  });

  it("已中止的 signal 直接拒绝，不发起请求", async () => {
    const { fetch, calls } = fakeFetch(() => textResponse("不应被使用"));
    const generator = createPiTitleGenerator({ fetch });
    const controller = new AbortController();
    controller.abort();

    await expect(
      generator.generateTitle({ messages: MESSAGES, signal: controller.signal }),
    ).rejects.toBeInstanceOf(Error);
    expect(calls).toHaveLength(0);
  });

  it("8 秒超时中止请求（timeoutMs=8000）", async () => {
    vi.useFakeTimers();
    let aborted = false;
    const fn = vi.fn(
      (_input: FetchInput, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const requestSignal = init?.signal as AbortSignal;
          requestSignal.addEventListener(
            "abort",
            () => {
              aborted = true;
              reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
          );
        }),
    );
    const generator = createPiTitleGenerator({ fetch: fn as unknown as FetchFunction });
    const controller = new AbortController();
    const settled = generator
      .generateTitle({ messages: MESSAGES, signal: controller.signal })
      .then(() => null)
      .catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(7_999);
    expect(aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(aborted).toBe(true);

    controller.abort();
    expect(await settled).toBeInstanceOf(Error);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("429 可重试：两次限流后成功（共 3 次请求）", async () => {
    let attempt = 0;
    const { fetch, calls } = fakeFetch(() => {
      attempt += 1;
      return attempt <= 2
        ? errorResponse(429, "rate limited", { "retry-after-ms": "0" })
        : textResponse("北京三日游");
    });
    const generator = createPiTitleGenerator({ fetch });

    await expect(generator.generateTitle({ messages: MESSAGES, signal: signal() })).resolves.toBe(
      "北京三日游",
    );
    expect(calls).toHaveLength(3);
  });

  it("5xx 可重试", async () => {
    let attempt = 0;
    const { fetch, calls } = fakeFetch(() => {
      attempt += 1;
      return attempt === 1
        ? errorResponse(503, "temporarily unavailable", { "retry-after-ms": "0" })
        : textResponse("北京三日游");
    });
    const generator = createPiTitleGenerator({ fetch });

    await expect(generator.generateTitle({ messages: MESSAGES, signal: signal() })).resolves.toBe(
      "北京三日游",
    );
    expect(calls).toHaveLength(2);
  });

  it("连续 429 最多重试两次（共 3 次请求）后失败", async () => {
    const { fetch, calls } = fakeFetch(() =>
      errorResponse(429, "rate limited", { "retry-after-ms": "0" }),
    );
    const generator = createPiTitleGenerator({ fetch });

    await expect(
      generator.generateTitle({ messages: MESSAGES, signal: signal() }),
    ).rejects.toBeInstanceOf(Error);
    expect(calls).toHaveLength(3);
  });

  it("4xx 不重试，且错误不泄露响应正文", async () => {
    const { fetch, calls } = fakeFetch(() => errorResponse(400, "SENSITIVE_PROVIDER_BODY"));
    const generator = createPiTitleGenerator({ fetch });

    const error = await generator
      .generateTitle({ messages: MESSAGES, signal: signal() })
      .then(() => null)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain("SENSITIVE_PROVIDER_BODY");
    expect(calls).toHaveLength(1);
  });

  it("网络错误可重试", async () => {
    vi.useFakeTimers();
    let attempt = 0;
    const fn = vi.fn(async () => {
      attempt += 1;
      if (attempt <= 2) throw new TypeError("fetch failed");
      return textResponse("北京三日游");
    });
    const generator = createPiTitleGenerator({ fetch: fn as unknown as FetchFunction });
    const promise = generator.generateTitle({ messages: MESSAGES, signal: signal() });

    await vi.advanceTimersByTimeAsync(2_000);
    await expect(promise).resolves.toBe("北京三日游");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("服务端要求超过 1 秒的重试延迟时立即失败（maxRetryDelayMs=1000）", async () => {
    const { fetch, calls } = fakeFetch(() =>
      errorResponse(429, "slow down", { "retry-after": "2" }),
    );
    const generator = createPiTitleGenerator({ fetch });
    const startedAt = Date.now();

    await expect(
      generator.generateTitle({ messages: MESSAGES, signal: signal() }),
    ).rejects.toBeInstanceOf(Error);
    expect(calls).toHaveLength(1);
    expect(Date.now() - startedAt).toBeLessThan(1_000);
  });
});
