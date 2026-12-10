# Data Model

本次为纯前端展示层重构：后端数据模型与前端类型全部保持不变，不新增、删除或修改任何字段（FR-002）。此处记录「不变的数据契约」与「新的展示组件模型」。

## 数据实体（不变）

前端 `src/types.ts` 既有类型原样沿用，字段与含义完全一致：

| 类型 | 关键字段 | 说明 |
|------|---------|------|
| `Itinerary` | `id, destination, days, budget, intercityTransport?, status, items, createdAt, updatedAt` | 一次行程规划 |
| `ItineraryItem` | `id, day, type, name, timeSlot, location, cost, status, sourceRef?` | 某天内某类型安排（attraction/hotel/transport/dining） |
| `Budget` | `amount, currency, scope` | 当地花销预算（scope 固定 `local`） |
| `IntercityTransport` | `mode, costEstimate` | 跨城大交通，单列、不计入当地预算 |
| `ItinerarySummary` | `id, status, createdAt, updatedAt` | 列表用非敏感元数据 |
| `Message`（UI 态） | `role: "user" \| "assistant", text: string` | 会话内消息，其中 assistant 为 Markdown 源文本 |

字段语义、枚举取值与后端契约以 001 规格的 `data-model.md`、本目录 `contracts/api.md` 为准；本特性只改展示、不改语义。

## 展示组件模型（新增）

「视觉皮肤」层引入的组件清单与映射（不做数据变更）：

| 区域 | 现有实现 | 重构后 | 保留的可访问性契约 |
|------|---------|--------|-------------------|
| 发送/生成中 | `<button>` | `<Button>`（default） | 文本「发送/生成中…」，`disabled` 与 busy/空值联动 |
| 收起/展开 | `<button>` | `<Button>`（outline） | 文本「收起行程/展开行程」，`aria-expanded` |
| 取消 | `<button>` | `<Button>`（ghost） | 文本「取消」 |
| 删除行程 | `<button>` | `<Button>`（destructive） | `aria-label="删除行程"` |
| 确认删除 | `<button>` | `<Button>`（destructive） | 文本「确认删除」 |
| 需求输入 | `<input>` | `<Input>` | `aria-label="旅行需求"` |
| 主题切换 | （无） | `<Button>`（ghost, icon）+ `ThemeProvider` | `aria-label` 明暗切换，`.dark` on `<html>` |
| 行程卡片 | `<section>` | `<Card>` | `aria-label="行程"` |
| 按天表格 | `<table>` | `<Table>` | 真实 `<table>`，列：类型/时段/安排/地点/费用 |

主题偏好为运行时态：`localStorage` 键（如 `travel-assistant-theme`，取值 `light`/`dark`），非业务数据、非敏感。