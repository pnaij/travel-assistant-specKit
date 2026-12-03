# Tool Contract（Agent 可调用工具）

工具以 `AgentTool`（`@earendil-works/pi-agent-core`）定义，参数用 `@earendil-works/pi-schema`（`obj`/`str` 等）声明。所有工具出站请求统一走超时 + 重试 HttpClient（宪法 III）。

## 工具清单

### search_attractions

描述：按城市/关键词搜索景点。
参数：`{ city: string, keyword?: string, limit?: number }`（`limit` 默认 5，≤20）
返回：`{ results: [{ name: string, address: string, category: string, location?: string }] }`
数据源：高德 POI 搜索。

### search_hotels

描述：按城市/区域/价格段搜索酒店。
参数：`{ city: string, area?: string, priceMin?: number, priceMax?: number }`
返回：`{ results: [{ name: string, address: string, priceRange?: string, location?: string }] }`
数据源：高德 POI 搜索（酒店类目）。

### search_restaurants

描述：按城市/关键词搜索餐饮。
参数：`{ city: string, keyword?: string, limit?: number }`
返回：`{ results: [{ name: string, address: string, category: string }] }`
数据源：高德 POI 搜索（餐饮类目）。

### search_transit

描述：当地交通路线规划（景点/酒店之间）。
参数：`{ city: string, origin: string, destination: string, mode?: "transit" | "driving" | "walking" }`
返回：`{ durationMinutes: number, distanceMeters: number, fareEstimate?: number, routeSummary: string }`
数据源：高德路线规划。

### get_weather

描述：查询目的地未来几天天气，辅助按天排程。
参数：`{ city: string, days?: number }`（`days` 默认 3，≤7）
返回：`{ forecasts: [{ date: string, text: string, tempMinC: number, tempMaxC: number }] }`
数据源：和风天气。

## 约定

- 参数校验失败 → 工具返回 `{ error }` 并附原因（不触发重试）。
- 上游超时/限流 → 内部重试；仍失败返回 `{ error, retried: true }`，由 Agent 以可理解文字告知用户。
- 持久失败（如外部服务不可用）不得无限等待或静默失败（宪法 III / FR-009）。
- 工具结果不得将隐私字段写入日志（宪法 IV）。