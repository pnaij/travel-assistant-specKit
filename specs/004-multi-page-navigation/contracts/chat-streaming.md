# Contract: 聊天流式接口与打断语义（Rev 2 新增）

> `POST /conversations/:id/messages` 的 SSE 事件契约沿用既有实现；本合约固定「可打断」这一前端-后端协作语义。

## 请求

- `POST /api/conversations/:id/messages`，`requireAuth`（无效会话 → 401）。
- Body：`{ "text": string }`；`text` 为空 → 400。
- 鉴权与归属：会话不存在或非本人 → 404（不泄露存在性）。

## 响应（SSE 事件流）

`Content-Type: text/event-stream`；事件块以 `event:` / `data:` 行构成，以 `\n\n` 分隔：

| 事件 | data 结构 | 语义 |
|------|-----------|------|
| `token` | `{ "delta": string }` | 流式正文增量（经围栏过滤） |
| `itinerary` | `{ "itinerary": Itinerary }` | 本轮产出的行程（解密后全量） |
| `done` | `{ "itineraryId": string \| null }` | 本轮结束 |
| `error` | `{ "message": string }` | 外部失败（脱敏，不泄露内部信息） |

## 打断语义（FR-010 / FR-011）

- **前端主动中止**：`sendMessage(conversationId, text, handlers, { signal })` 接受 `AbortSignal`，透传 `authFetch → fetch`；「打断」点击触发对应 `AbortController.abort()`，底层连接随 fetch 中止而断开。
- **后端停止本轮**：消息 SSE 路由监听 `req` `aborted` / `res` `close`，调用 `session.agent.abort()` 停止当前 Pi Agent 运行（`Agent.abort()` 官方中断通道）；事件写入对已关闭连接 no-op。
- **结果约定**：
  - 客户端在这个轮次收到到 abort 时，`sendMessage` 以「中止」结果返回（区分于 `error`），不触发用户可见错误提示。
  - 后端对已中止的轮次**不持久化**该轮消息（不追加不完整助手文本）；用户文本/正文的已生成部分由前端内存保留（会话内有效，F5 后由既有历史恢复，不含被中止轮）。
  - 后端中断后 `sessions` 中该会话的 `Agent` 状态由下一轮 `prompt` 正常复用（Pi 循环支持中止后继续）。

## 约束

- 中断不涉及瀑布式外部调用变更；后端不再为已断开的响应继续驱动模型与工具，避免后台空转（FR-011）。