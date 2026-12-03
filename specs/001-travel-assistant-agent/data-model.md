# Data Model

行程与位置属隐私数据，在存储层整体加密（见 plan.md Constitution Check IV / research.md R3）。以下为解密后的逻辑模型。

## 实体

### TripRequest（旅行需求）

用户文字输入经澄清后结构化，作为生成行程的输入约束。

| 字段 | 类型 | 说明 |
|------|------|------|
| destination | string | 目的地 |
| days | int | 天数，1–30 |
| budget.amount | number | 预算金额 |
| budget.currency | string | 默认 `CNY` |
| budget.scope | string | 固定 `local`（当地花销，跨城大交通单列） |
| preferences | object? | 交通方式、餐饮口味、节奏等可选偏好 |

### Itinerary（行程）

一次旅行规划的产出。

| 字段 | 类型 | 说明 |
|------|------|------|
| id | string (UUID) | 主键 |
| destination | string | 目的地 |
| days | int | 总天数 |
| budget | object | 同 TripRequest.budget |
| intercityTransport | object? | `{ mode, costEstimate }`，单列、不计入当地预算 |
| status | enum | `draft` \| `confirmed` |
| items | ItineraryItem[] | 行程项 |
| createdAt / updatedAt | ISO datetime | 时间戳 |

约束：行程须覆盖景点/酒店/交通/餐饮四类；当地总费用（当地交通+景点+酒店+餐饮）在预算 ±10% 内或显式说明超支（FR-004）。

### ItineraryItem（行程项）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | string (UUID) | 主键 |
| day | int | 所属天数，1..days |
| type | enum | `attraction` \| `hotel` \| `transport` \| `dining` |
| name | string | 名称 |
| timeSlot | string | 时段（如「上午」「第 2 晚」） |
| location | string | 地点（隐私 → 加密） |
| cost | number | 费用估算 |
| status | enum | `proposed` \| `confirmed` \| `replaced` \| `removed` |
| sourceRef | string? | 高德/和风的返回引用 |

其中 `type = transport` 指当地交通；跨城大交通不入此类、单列于 `intercityTransport`。

### Feedback（反馈）

| 字段 | 类型 | 说明 |
|------|------|------|
| targetItemId | string? | 目标行程项；为空表示整体增删 |
| change | enum | `replace` \| `remove` \| `add` \| `reschedule` |
| payload | string | 自然语言或结构化变更 |
| appliedAt | ISO datetime | 应用时间 |

### Conversation（会话，内存态）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | string | 会话 id |
| messages | AgentMessage[] | Pi 会话消息（内存，不落盘） |
| itineraryId | string? | 关联已落盘行程 |

说明：`messages` 为内存态 Pi `AgentMessage[]`；API `GET /conversations/:id/messages`
返回其脱敏投影 `{ role, text, ts }`（`ts` 取各消息的 timestamp），不暴露原始 AgentMessage 结构。

## 状态机

- **Itinerary.status**: `draft` →（用户确认）→ `confirmed`；`draft` 可反复调整。
- **ItineraryItem.status**: `proposed` → `confirmed` | `replaced` | `removed`。

## 关系

- TripRequest --生成--> Itinerary（当前为 1:1）
- Itinerary --包含--> ItineraryItem（1:N）
- Itinerary --被调整--> Feedback（1:N）
- Conversation --关联--> Itinerary（N:1，可加载历史行程继续调整）

## 存储映射（加密落盘）

- 每份 Itinerary 整体序列化为 JSON，用 AES-256-GCM 加密后写为 `<id>.enc`（文件名仅含 UUID，不泄露信息）。
- 索引文件仅记录非敏感元数据：`id`、`status`、`createdAt`、`updatedAt`；不含目的地/位置。
- 解密密钥来自 `TRAVEL_ENCRYPTION_KEY`；日志与异常不得输出明文行程字段。
- 职责边界：`backend/src/storage/` 负责密文文件（`<id>.enc`）与最小索引的原子读写，
  并调用 `crypto/cipher` 完成加解密；`backend/src/services/itinerary/` 负责行程业务编排，
  只调用 storage 的读写接口，不直接操作文件系统或加解密逻辑。