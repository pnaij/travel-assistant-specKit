import { obj, oneOf, opt, str } from "@earendil-works/pi-schema";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { AmapClient } from "../../services/amap/amap.js";
import { describeError, errorResult, jsonResult } from "./shared.js";

const parameters = obj({
  city: str({ description: "城市名称，如 北京" }),
  origin: str({ description: "出发地点名称" }),
  destination: str({ description: "目的地点名称" }),
  mode: opt(oneOf(["transit", "driving", "walking"] as const, { description: "交通方式，默认 transit" })),
});

export function createTransitTool(amap: AmapClient): AgentTool<typeof parameters> {
  return {
    name: "search_transit",
    label: "当地交通",
    description: "规划当地两个地点之间的交通路线，返回时长、距离与费用估算。",
    parameters,
    async execute(_toolCallId, params) {
      try {
        const result = await amap.searchTransit(params.city, params.origin, params.destination, params.mode ?? "transit");
        return jsonResult(result);
      } catch (err) {
        return errorResult(describeError(err));
      }
    },
  };
}