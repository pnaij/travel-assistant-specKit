import { int, obj, opt, str } from "@earendil-works/pi-schema";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { QWeatherClient } from "../../services/qweather/qweather.js";
import { describeError, errorResult, jsonResult } from "./shared.js";

const parameters = obj({
  city: str({ description: "城市名称，如 北京" }),
  days: opt(int({ minimum: 1, maximum: 7, description: "预报天数，默认 3" })),
});

export function createWeatherTool(qweather: QWeatherClient): AgentTool<typeof parameters> {
  return {
    name: "get_weather",
    label: "查询天气",
    description: "查询目的地未来几天天气，辅助按天排程。",
    parameters,
    async execute(_toolCallId, params) {
      try {
        const forecasts = await qweather.getForecasts(params.city, params.days ?? 3);
        return jsonResult({ forecasts });
      } catch (err) {
        return errorResult(describeError(err));
      }
    },
  };
}