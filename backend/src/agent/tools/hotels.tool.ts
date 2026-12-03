import { num, obj, opt, str } from "@earendil-works/pi-schema";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { AmapClient } from "../../services/amap/amap.js";
import { describeError, errorResult, jsonResult } from "./shared.js";

const parameters = obj({
  city: str({ description: "城市名称，如 北京" }),
  area: opt(str({ description: "可选区域/商圈，如 国贸" })),
  priceMin: opt(num({ minimum: 0, description: "可选最低价格" })),
  priceMax: opt(num({ minimum: 0, description: "可选最高价格" })),
});

export function createHotelsTool(amap: AmapClient): AgentTool<typeof parameters> {
  return {
    name: "search_hotels",
    label: "搜索酒店",
    description: "按城市/区域搜索酒店，返回名称、地址与可选价格区间。",
    parameters,
    async execute(_toolCallId, params) {
      try {
        const results = await amap.searchHotels(params.city, params.area, params.priceMin, params.priceMax);
        return jsonResult({ results });
      } catch (err) {
        return errorResult(describeError(err));
      }
    },
  };
}