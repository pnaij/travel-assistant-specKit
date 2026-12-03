import { int, obj, opt, str } from "@earendil-works/pi-schema";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { AmapClient } from "../../services/amap/amap.js";
import { describeError, errorResult, jsonResult } from "./shared.js";

const parameters = obj({
  city: str({ description: "城市名称，如 北京" }),
  keyword: opt(str({ description: "可选搜索关键词，如 故宫" })),
  limit: opt(int({ minimum: 1, maximum: 20, description: "返回数量，默认 5" })),
});

export function createAttractionsTool(amap: AmapClient): AgentTool<typeof parameters> {
  return {
    name: "search_attractions",
    label: "搜索景点",
    description: "按城市/关键词搜索景点，返回名称、地址、类别与位置。",
    parameters,
    async execute(_toolCallId, params) {
      try {
        const results = await amap.searchAttractions(params.city, params.keyword, params.limit ?? 5);
        return jsonResult({ results });
      } catch (err) {
        return errorResult(describeError(err));
      }
    },
  };
}