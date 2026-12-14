# Data Model: 多页面导航与内容重叠修复（Rev 2）

## 概览

本功能几乎不新增**持久化**实体，主要引入「前端视图状态」与「生成阶段状态」两个**非持久化**概念，并保留 Rev 1 已落地的「行程列表摘要」`days` 字段扩充。

## View（前端视图状态，非持久化）

- 字段：
  - `id`: `"chat" | "itineraries" | "itinerary-detail" | "change-password" | "user-admin"`
  - `selectedItineraryId?`: 当 `id === "itinerary-detail"` 时携带目标行程 id
- 约束：任意时刻仅一个激活视图；切换视图不改动 `chat` 视图内部状态（会话/消息/生成态保活）。
- 可见性：`change-password` 登录可见；`user-admin` 仅 `role === "admin"` 可见。
- 承载形态：Rev 2 起由**左侧边栏**驱动切换，「聊天」「我的行程」为边栏一级入口，`itinerary-detail` 视为「我的行程」的激活态。

## GenerationPhase（生成阶段状态，非持久化）

- 字段：`"idle" | "thinking" | "streaming"`（取代 Rev 1 的 `busy: boolean`；`busy = thinking | streaming`）。

| 阶段 | 含义 | 触发 |
|------|------|------|
| `idle` | 无进行中的生成 | 初始；`done`/`error`/打断后复位 |
| `thinking` | 已发送、尚未收到首个正文 token | `handleSend` 成功发起后 |
| `streaming` | 正在流式输出正文 | 首次 `onToken` |

- 驱动的 UI：`thinking` → 输出区下方渲染「思考中」；`!== idle` → 发送按钮变为「打断」；`idle` → 输入框可编辑。
- AbortSignal（非持久化）：每轮生成持有一个 `AbortController` 引用，打断时 `abort()`，复用前端 `AbortSignal` 语义。

## ItineraryIndexEntry（后端明文索引，已实现）

- 字段：`id`（UUID）、`ownerId`、`status`（`draft | confirmed`）、`createdAt`、`updatedAt`、**`days?: number`（新增，可选）**。
- 约束：明文索引仅追加非敏感字段；禁止加入 `destination`/位置/身份等隐私字段（宪法 IV）。
- 兼容性：既有已保存行程的索引条目无 `days`，读取方须容忍缺失（前端列表回退为不带天数展示）。

## ItinerarySummary（列表响应 / 前端类型，已实现）

- 字段：`id`、`status`、`createdAt`、`updatedAt`、**`days?: number`**。
- 关系：与 `Itinerary` 一一对应；不带 `destination`，仅作列表摘要。

## Itinerary（既有，不变）

- `destination`、`items` 等位置/行程字段保持**加密存储**，仅在 `GET /api/itineraries/:id` 解密后返回给详情页。

## User / UserAccount（既有，不变）

- `role` 决定侧边栏账户操作入口可见性（`admin` 额外可见「用户管理」）。

## Conversation / ConversationSummary（既有，选中态提升）

- 会话实体语义不变；新增的是**前端状态归属**：`conversations[]` 与 `conversationId`（当前选中会话）由 `App` 单点持有，`Sidebar` 与 `ChatView` 共同消费（见 research R2）。
- 会话摘要不携带行程目的地，边栏会话列表仅展示日期，满足宪法 IV。