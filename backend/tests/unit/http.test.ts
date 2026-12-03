import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpClient, isRetryableStatus } from "../../src/services/http/client.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HttpClient（超时 + 重试 + 错误分类）", () => {
  it("成功返回解析后的 JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    const http = new HttpClient({ defaultRetries: 0 });
    await expect(http.get<{ ok: number }>("http://test")).resolves.toEqual({ ok: 1 });
  });

  it("5xx 可重试，重试后成功", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 503))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const http = new HttpClient({ defaultRetries: 3, baseDelayMs: 1, maxDelayMs: 2 });
    await expect(http.get<{ ok: boolean }>("http://test")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("4xx 不可重试，仅调用一次", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}, 401));
    vi.stubGlobal("fetch", fetchMock);
    const http = new HttpClient({ defaultRetries: 3, baseDelayMs: 1, maxDelayMs: 2 });
    await expect(http.get("http://test")).rejects.toMatchObject({
      code: "HTTP_STATUS",
      status: 401,
      retryable: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("429 可重试", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 429))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const http = new HttpClient({ defaultRetries: 1, baseDelayMs: 1, maxDelayMs: 2 });
    await expect(http.get("http://test")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("超时抛 TIMEOUT（可重试）", async () => {
    const fetchMock = vi.fn().mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const http = new HttpClient();
    await expect(http.get("http://test", { timeoutMs: 10, retries: 0 })).rejects.toMatchObject({
      code: "TIMEOUT",
      retryable: true,
    });
  });

  it("网络错误分类为 NETWORK（可重试）", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetchMock);
    const http = new HttpClient({ defaultRetries: 0 });
    await expect(http.get("http://test")).rejects.toMatchObject({
      code: "NETWORK",
      retryable: true,
    });
  });

  it("isRetryableStatus 正确分类", () => {
    expect(isRetryableStatus(429)).toBe(true);
    expect(isRetryableStatus(500)).toBe(true);
    expect(isRetryableStatus(503)).toBe(true);
    expect(isRetryableStatus(400)).toBe(false);
    expect(isRetryableStatus(401)).toBe(false);
    expect(isRetryableStatus(404)).toBe(false);
    expect(isRetryableStatus(200)).toBe(false);
  });
});