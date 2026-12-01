# Data Model: 多轮对话行程规划助手

领域实体及关系，来自 `spec.md` 的 Key Entities，并补充对话消息与状态。

## 实体

### Conversation（对话会话）

一次多轮对话的上下文记录。

| 字段 | 类型 | 说明 | 约束 |
|------|------|------|------|
| id | string (UUID) | 会话唯一标识 | 必填、唯一、不可变 |
| created_at | datetime (ISO-8601) | 创建时间 | 必填 |
| updated_at | datetime | 最近更新时间 | 必填 |
| status | enum | `active` / `saved` | 默认 `active` |
| messages | list[Message] | 全部历史消息 | 由事件重放重建 |
| current_itinerary | Itinerary \| null | 当前行程草稿 | 尚未生成时为 null |

**状态转换**: `active → saved`（用户确认保存）；`active` 可长期停留直至用户放弃或
超时脚本归档。

### Message（消息）

对话中的一条消息，也是 JSONL 持久化的最小单元。

| 字段 | 类型 | 说明 | 约束 |
|------|------|------|------|
| id | string (UUID) | 消息唯一标识 | 必填、唯一 |
| conversation_id | string | 所属会话 | 必填 |
| role | enum | `user` / `assistant` / `system` | 必填 |
| content | string | 文本内容 | 必填、非空 |
| created_at | datetime | 发送时间 | 必填 |
| metadata | object \| null | 可选附加信息 | 不记录 PII/密钥 |

### Itinerary（行程）

一份规划结果。

| 字段 | 类型 | 说明 | 约束 |
|------|------|------|------|
| id | string (UUID) | 行程唯一标识 | 必填、唯一 |
| destination | string | 目的地（城市/地区） | 必填、非空 |
| start_date | date | 出发日期 | 必填 |
| end_date | date | 结束日期 | 必填、`end_date >= start_date` |
| travelers | int | 同行人数 | 必填、`>= 1` |
| budget | decimal \| null | 预算上限（可选） | 非负 |
| preferences | Preference | 用户偏好 | 必填 |
| days | list[DayPlan] | 每日计划 | 与天数一致 |
| status | enum | `draft` / `saved` | 默认 `draft` |

**状态转换**: `draft → saved`（FR-006 保存确认）。修改行程仅作用于 `draft`，保存后
成为新的 `saved` 快照（保留历史版本由 JSONL 事件溯源）。

### DayPlan（日计划）

行程中某一天的安排。

| 字段 | 类型 | 说明 | 约束 |
|------|------|------|------|
| date | date | 当天日期 | 必填，在行程日期范围内 |
| activities | list[Activity] | 活动项（按时间排序） | 可空 |
| accommodation | string \| null | 住宿建议 | 可选 |

### Activity（活动项）

单个景点或活动。

| 字段 | 类型 | 说明 | 约束 |
|------|------|------|------|
| name | string | 名称 | 必填、非空 |
| start_time | time \| null | 开始时间 | 可选 |
| end_time | time \| null | 结束时间 | 可选、`end_time >= start_time` |
| type | enum | `attraction` / `dining` / `transport` / `accommodation` | 必填 |
| notes | string \| null | 备注 | 可选 |

### Preference（用户偏好）

用户在对话中表达的约束。

| 字段 | 类型 | 说明 | 约束 |
|------|------|------|------|
| interests | list[string] | 兴趣点（历史/美食/购物…） | 可空 |
| pace | enum \| null | 节奏（`relaxed` / `balanced` / `tight`） | 可选 |
| budget | decimal \| null | 预算 | 非负 |
| special_needs | list[string] | 特殊需求（无障碍等） | 可空 |

## 关系

- `Conversation 1 ─ N Message`
- `Conversation 1 ─ 0..1 Itinerary`（当前草稿）
- `Itinerary 1 ─ N DayPlan`
- `DayPlan 1 ─ N Activity`
- `Itinerary 1 ─ 1 Preference`

## 校验规则（对应功能需求）

- FR-003: 缺少 `destination` / `start_date` / `end_date` / `travelers` 时，agent 不进
  入 `generate`，而进入 `clarify` 追问。
- FR-004: `end_date < start_date` 或日期与天数不一致 → 判定为矛盾，触发 `clarify`。
- FR-009: 修改导致总预算/天数越界 → 触发冲突提示并给替代方案。
- JSONL 事件序号单调递增，重放时校验会话 ID 一致，异常则记录日志并停止该会话重放。