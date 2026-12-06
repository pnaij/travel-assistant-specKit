import { describe, expect, it } from "vitest";
import { createQWeatherClient } from "../../src/services/qweather/qweather.js";
import { HttpError } from "../../src/services/http/client.js";
import type { HttpRequestOptions } from "../../src/services/http/client.js";
import { createMockHttp } from "../helpers.js";

const HOST = "https://abcxyz.qweatherapi.com";

interface SeenRequest {
  url: string;
  headers?: Record<string, string>;
}

/** 按请求 URL 路由到 fixture，并记录实际请求的鉴权头，供鉴权断言。 */
function recorder(handler: (url: string) => unknown) {
  const seen: SeenRequest[] = [];
  const handle = (url: string, options?: HttpRequestOptions): unknown => {
    seen.push({ url, headers: options?.headers });
    return handler(url);
  };
  return {
    get: (url: string, options?: HttpRequestOptions) => Promise.resolve(handle(url, options) as never),
    post: (url: string, _body: unknown, options?: HttpRequestOptions) =>
      Promise.resolve(handle(url, options) as never),
    request: (url: string, options?: HttpRequestOptions) => Promise.resolve(handle(url, options) as never),
    seen,
  };
}

describe("qweather 适配器（专属 API Host 新形态）", () => {
  it("用专属 host + X-QW-Api-Key 鉴权返回逐日预报", async () => {
    const http = recorder((url) => {
      if (url.includes("/geo/v2/city/lookup")) {
        return { code: "200", location: [{ id: "101010100" }] };
      }
      if (url.includes("/v7/weather/3d")) {
        return {
          code: "200",
          daily: [{ fxDate: "2026-12-03", textDay: "晴", tempMin: "-2", tempMax: "9" }],
        };
      }
      throw new Error(`unexpected url: ${url}`);
    });
    const qw = createQWeatherClient(http, "qweather-key", { apiHost: HOST });

    await expect(qw.getForecasts("北京", 3)).resolves.toEqual([
      { date: "2026-12-03", text: "晴", tempMinC: -2, tempMaxC: 9 },
    ]);

    expect(http.seen).toHaveLength(2);
    expect(http.seen[0]?.url.startsWith(HOST)).toBe(true);
    expect(http.seen.every((r) => r.headers?.["X-QW-Api-Key"] === "qweather-key")).toBe(true);
    // 密钥不再出现在查询串里。
    expect(http.seen.every((r) => !r.url.includes("key="))).toBe(true);
  });

  it("缺失 apiHost 即以可理解信息抛错，不发请求", async () => {
    const http = recorder(() => ({ code: "200", location: [] }));
    const qw = createQWeatherClient(http, "qweather-key", { apiHost: "" });
    await expect(qw.getForecasts("北京")).rejects.toThrow(/QWEATHER_HOST_URL|apiHost/);
    expect(http.seen).toHaveLength(0);
  });

  it("旧主机退役的 404 被识别为路径迁移提示", async () => {
    const http = recorder(() => {
      throw new HttpError("HTTP 404", { code: "HTTP_STATUS", retryable: false, status: 404 });
    });
    const qw = createQWeatherClient(http, "qweather-key", { apiHost: "https://geoapi.qweather.com" });
    await expect(qw.getForecasts("北京")).rejects.toThrow(/QWEATHER_HOST_URL|专属/);
  });

  it("认证失败 401 抛错", async () => {
    const http = createMockHttp(() => ({ code: "401" }));
    const qw = createQWeatherClient(http, "bad-key", { apiHost: HOST });
    await expect(qw.getForecasts("北京")).rejects.toThrow(/401/);
  });

  it("查询城市未命中返回空数组", async () => {
    const http = createMockHttp(() => ({ code: "200", location: [] }));
    const qw = createQWeatherClient(http, "qweather-key", { apiHost: HOST });
    await expect(qw.getForecasts("不存在的地方")).resolves.toEqual([]);
  });
});
