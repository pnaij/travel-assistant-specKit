# JSONL 事件契约（对话持久化）

对话以 append-only JSONL 持久化，每行一个 JSON 事件记录；事件按写入顺序单调递增，
重放时按序号重建会话状态。

## 文件位置

`data/conversations/{conversation_id}.jsonl`（入库前由 `.gitignore` 排除）。

## 事件记录通用结构

```json
{ "seq": 1, "ts": "2026-12-01T00:00:00Z", "event": "STRING", "payload": { } }
```

| 字段 | 类型 | 说明 | 约束 |
|------|------|------|------|
| seq | int | 会话内升序序号 | 必填、从 1 起、严格递增 |
| ts | datetime | 事件时间 | 必填、ISO-8601 |
| event | string | 事件类型 | 必填（见下表） |
| payload | object | 事件负载 | 取决于类型 |

## 事件类型

| event | payload | 含义 |
|-------|---------|------|
| `conversation.created` | `{ conversation_id }` | 创建会话 |
| `user.message` | `{ message_id, content }` | 用户消息 |
| `assistant.message` | `{ message_id, content }` | 助手消息 |
| `itinerary.generated` | `{ itinerary }`（见 data-model.md） | 生成/更新行程草稿 |
| `itinerary.saved` | `{ itinerary_id }` | 确认保存 |

## 重放规则

- 只重放 `event` 为已知类型的记录；未知类型记结构化日志后跳过。
- 若 `seq` 出现跳号或重复，记日志并停止该会话重放（保护一致性）。
- 重放不得读取或写出 PII 到日志；原始消息正文仅在内存中重建后返回给用户。

## 一致性要求

- 追加只写不修改既有行（不可变历史，符合可审计性）。
- 每类事件必须由契约测试验证字段结构与类型（章程原则四）。