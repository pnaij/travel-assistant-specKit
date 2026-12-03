import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { AmapClient } from "../../services/amap/amap.js";
import type { QWeatherClient } from "../../services/qweather/qweather.js";
import { createAttractionsTool } from "./attractions.tool.js";
import { createHotelsTool } from "./hotels.tool.js";
import { createRestaurantsTool } from "./restaurants.tool.js";
import { createTransitTool } from "./transit.tool.js";
import { createWeatherTool } from "./weather.tool.js";

export interface ToolDeps {
  amap: AmapClient;
  qweather: QWeatherClient;
}

/** 组装全部 AgentTool（search_* / get_weather），注册到 agent.state.tools。 */
export function createTools(deps: ToolDeps): AgentTool[] {
  return [
    createAttractionsTool(deps.amap),
    createHotelsTool(deps.amap),
    createRestaurantsTool(deps.amap),
    createTransitTool(deps.amap),
    createWeatherTool(deps.qweather),
  ];
}