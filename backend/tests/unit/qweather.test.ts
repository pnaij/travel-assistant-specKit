import { describe, expect, it } from "vitest";
import { createQWeatherClient } from "../../src/services/qweather/qweather.js";
import { createMockHttp } from "../helpers.js";

describe("qweather 适配器", () => {
  it("返回逐日预报", async () => {
    const qweather = createQWeatherClient(
      createMockHttp((url) => {
        if (url.includes("city/lookup")) {
          return { code: "200", location: [{ id: "101010100" }] };
        }
        if (url.includes("weather/3d")) {
          return {
            code: "200",
            daily: [{ fxDate: "2026-12-03", textDay: "晴", tempMin: "-2", tempMax: "9" }],
          };
        }
        throw new Error(`unexpected url: ${url}`);
      }),
      "qweather-key",
    );
    await expect(qweather.getForecasts("北京", 3)).resolves.toEqual([
      { date: "2026-12-03", text: "晴", tempMinC: -2, tempMaxC: 9 },
    ]);
  });

  it("认证失败抛错", async () => {
    const qweather = createQWeatherClient(
      createMockHttp(() => ({ code: "401" })),
      "bad-key",
    );
    await expect(qweather.getForecasts("北京")).rejects.toThrow(/401/);
  });

  it("未查询到城市返回空数组", async () => {
    const qweather = createQWeatherClient(
      createMockHttp(() => ({ code: "200", location: [] })),
      "qweather-key",
    );
    await expect(qweather.getForecasts("不存在的地方")).resolves.toEqual([]);
  });
});