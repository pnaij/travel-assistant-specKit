# API Contract（前端 ↔ 后端）— 冻结、零变更

> 本特性明确要求「保持后端接口与数据契约完全不变」（spec FR-002）。此契约与 001-travel-assistant-agent 的 `contracts/api.md` 完全一致，**本次不做任何改动**。此处重述仅为把「前端展示层重构不得触碰契约」落到可核对处。

Base URL: `<host>:<port>/api`；请求/响应为 JSON；助手流式返回用 SSE（`text/event-stream`）。

## 通用约定

- 错误响应体：`{ "error": { "message": string } }`
- 时间戳：ISO 8601 字符串。

## 端点（前端当前实际消费 ∩ 完整契约）

| 方法/路径 | 前端是否消费 | 请求/响应要点 |
|-----------|:---:|--------------|
| `POST /conversations` | ✅ | 请求体均可选 `{ destination?, days?, budget?: { amount, currency? }, itineraryId? }`；响应 `201 { conversationId }` |
| `POST /conversations/:id/messages` | ✅ | 请求 `{ text }`；SSE 事件 `token{delta}` / `itinerary{itinerary}` / `done{itineraryId}` / `error{message}` |
| `DELETE /itineraries/:id` | ✅ | 响应 `204`（404 视为已删） |
| `GET /conversations/:id/messages` | 否（历史映射已实现但当前未接 UI） | `{ messages: [{role, text, ts}] }` |
| `GET /itineraries` | 否（`api.ts` 已封装但未接 UI） | `{ itineraries: [{id,status,createdAt,updatedAt}] }` |
| `GET /itineraries/:id` | 否 | `{ itinerary }` |
| `GET /itineraries/:id/export` | 否 | JSON 下载 |

## 约束（重构护栏）

- `api.ts` 的请求路径、请求体字段、响应解析字段、SSE 事件解析、错误文本提取逻辑**保持逐字节等价**；不得新增、删除或修改字段，不得改变空值/404 处理语义。
- 前端 `types.ts` 与后端 `Itinerary` 形状一一对应（见 `../data-model.md`），重构仅改渲染，不改类型。