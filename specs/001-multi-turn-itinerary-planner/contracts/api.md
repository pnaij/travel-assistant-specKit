# HTTP API 契约（后端 ↔ 前端）

基础约定：JSON 请求/响应，UTF-8 编码；时间戳用 ISO-8601；错误响应统一格式。所有
字段与状态码由契约测试锁定（章程原则四）。

## 错误响应格式

```json
{ "error": { "code": "STRING", "message": "STRING" } }
```

| HTTP 状态码 | 含义 |
|-------------|------|
| 404 | 会话不存在 |
| 409 | 状态冲突（如对已结束会话发消息） |
| 422 | 请求体校验失败 |
| 500 | 内部错误（不暴露原始异常） |

## 端点

### POST /conversations

创建新会话。

- 请求体：无（或可选初始偏好）
- 响应 `201`:

```json
{
  "conversation_id": "uuid",
  "status": "active",
  "created_at": "2026-12-01T00:00:00Z"
}
```

### POST /conversations/{id}/messages

向会话发送一条用户消息，同步返回助手回复与（可能的）行程草稿更新。

- 请求体:

```json
{ "content": "我计划去东京玩 5 天" }
```

- 响应 `200`:

```json
{
  "message": {
    "id": "uuid",
    "role": "assistant",
    "content": "好的，请问您的出发日期和同行人数是？",
    "created_at": "2026-12-01T00:00:01Z"
  },
  "itinerary": null
}
```

- 当生成/修改行程后，`itinerary` 字段返回当前行程草稿（结构见 `data-model.md`）。

### GET /conversations/{id}/itinerary

返回当前行程草稿，未生成时返回 `itinerary: null`。响应 `200`。

### POST /conversations/{id}/itinerary/save

确认保存当前草稿（对应 FR-006），状态置为 `saved`。

- 响应 `200`:

```json
{ "itinerary_id": "uuid", "status": "saved", "saved_at": "2026-12-01T00:00:30Z" }
```

### GET /conversations/{id}

重放并返回会话历史（对应 FR-007）。

- 响应 `200`:

```json
{
  "conversation_id": "uuid",
  "status": "saved",
  "messages": [ { "role": "user", "content": "…", "created_at": "…" } ],
  "itinerary": { "…": "…" }
}
```

### GET /conversations/{id}/itinerary/export

导出最终行程为纯文本/Markdown（对应 FR-008）。响应 `200`，`Content-Type:
text/plain`，body 为可复制文本。

## 安全与可观测性边界

- `AMAP_KEY`、LLM key 等仅存在于后端环境，绝不进入 API 响应。
- 日志记录会话 ID 与事件类型，不记录消息正文中的 PII 或密钥（章程原则五）。