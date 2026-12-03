import { describe, expect, it } from "vitest";
import { createAmapClient } from "../../src/services/amap/amap.js";
import { createMockHttp } from "../helpers.js";

function amapHttp() {
  return createMockHttp((url) => {
    if (url.includes("/v3/place/text")) {
      return {
        status: "1",
        pois: [
          {
            name: "故宫",
            type: "风景名胜;历史",
            address: "北京市东城区景山前街4号",
            location: "116.397,39.918",
          },
        ],
      };
    }
    if (url.includes("/v3/geocode/geo")) {
      return { status: "1", geocodes: [{ location: "116.397,39.918" }] };
    }
    if (url.includes("/v3/direction/")) {
      return {
        status: "1",
        route: { transits: [{ duration: "3600", distance: "5000" }] },
      };
    }
    throw new Error(`unexpected url: ${url}`);
  });
}

describe("amap 适配器", () => {
  it("searchAttractions 映射 POI 结果", async () => {
    const amap = createAmapClient(amapHttp(), "amap-key");
    await expect(amap.searchAttractions("北京", "故宫")).resolves.toEqual([
      {
        name: "故宫",
        address: "北京市东城区景山前街4号",
        category: "风景名胜;历史",
        location: "116.397,39.918",
      },
    ]);
  });

  it("searchTransit 返回时长/距离/摘要", async () => {
    const amap = createAmapClient(amapHttp(), "amap-key");
    await expect(amap.searchTransit("北京", "故宫", "国贸", "transit")).resolves.toMatchObject({
      durationMinutes: 60,
      distanceMeters: 5000,
      routeSummary: expect.stringContaining("60 分钟"),
    });
  });

  it("高德返回错误时抛出异常", async () => {
    const amap = createAmapClient(
      createMockHttp(() => ({ status: "0", info: "INVALID_USER_KEY" })),
      "bad-key",
    );
    await expect(amap.searchAttractions("北京")).rejects.toThrow(/INVALID_USER_KEY/);
  });
});