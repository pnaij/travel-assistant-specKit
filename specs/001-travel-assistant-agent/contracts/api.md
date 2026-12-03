# API Contract（前端 ↔ 后端）

Base URL: `http://<host>:<port>/api`；请求/响应正文为 JSON；流式返回用 SSE（`text/event-stream`）。

## 通用约定

- 错误响应体：`{ "error": { "code": string, "message": string } }`
- 时间戳：ISO 8601 字符串。

## 端点

### POST /conversations

创建会话。请求体（均可选）：`{ "destination"?: string, "days"?: number, "budget"?: { "amount": number, "currency"?: string } }`。
`currency` 缺省 `CNY`；`scope` 固定 `local`（当地花销，跨城大交通单列）。
响应：`201 { "conversationId": string }`

### POST /conversations/:id/messages

发送用户文字消息，流式返回助手回复。
请求体：`{ "text": string }`
响应（SSE，事件类型）：

| event | data | 说明 |
|-------|------|------|
| `token` | `{ "delta": string }` | 助手逐块文本 |
| `itinerary` | `{ "itinerary": <Itinerary> }` | 行程生成/更新后下发完整结构化行程 |
| `done` | `{ "itineraryId": string }` | 本轮结束 |
| `error` | `{ "message": string }` | 可理解的失败提示（如外部服务不可用） |

### GET /conversations/:id/messages

返回会话历史（内存会话存活期内）。
响应：`{ "messages": [{ "role": "user" | "assistant", "text": string, "ts": string }] }`

### GET /itineraries

列出已保存行程（仅非敏感元数据；不返回目的地/位置）。
响应：`{ "itineraries": [{ "id": string, "status": string, "createdAt": string, "updatedAt": string }] }`

### GET /itineraries/:id

读取单份行程（服务端解密后返回）。响应：`{ "itinerary": <Itinerary> }`

### GET /itineraries/:id/export

导出为 JSON（用户可控导出）。响应：`application/json`，正文为 `<Itinerary>`。

### DELETE /itineraries/:id

删除行程（不可恢复）。响应：`204`。

## 数据形状（Itinerary）

```json
{
  "id": "3f2c...",
  "destination": "北京",
  "days": 3,
  "budget": { "amount": 3000, "currency": "CNY", "scope": "local" },
  "intercityTransport": null,
  "status": "draft",
  "items": [
    {
      "id": "a1b2...",
      "day": 1,
      "type": "attraction",
      "name": "故宫",
      "timeSlot": "上午",
      "location": "北京东城区",
      "cost": 60,
      "status": "proposed",
      "sourceRef": null
    }
  ],
  "createdAt": "2026-12-03T10:00:00Z",
  "updatedAt": "2026-12-03T10:00:00Z"
}
```