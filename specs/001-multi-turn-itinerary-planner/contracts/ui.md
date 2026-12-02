# 前端 UI 契约（组件与设计系统）

本文件锁定前端的视觉设计 token 与组件接口，供实现与测试对齐。后端交互契约见
[api.md](./api.md)，数据结构见 [data-model.md](../data-model.md)。

## 设计 token

以下 token 在 `frontend/src/styles/tokens.css` 中定义为 CSS 自定义属性，是视觉一致性
的单一来源。值为建议初始值，实现时可微调并同步本表。

| Token | 初始值 | 说明 |
|-------|--------|------|
| `--color-primary` | `#0f766e` | 主色（用户气泡 / 主按钮 / 行程强调） |
| `--color-primary-strong` | `#115e59` | 主色 hover |
| `--color-bg` | `#f8fafc` | 页面背景 |
| `--color-surface` | `#ffffff` | 卡片 / 气泡背景 |
| `--color-surface-alt` | `#f1f5f9` | 助手气泡 / 次级背景 |
| `--color-text` | `#0f172a` | 主文本 |
| `--color-text-muted` | `#64748b` | 次要文本 |
| `--color-border` | `#e2e8f0` | 描边 |
| `--color-danger` | `#dc2626` | 错误状态 |
| `--space-1` 至 `--space-6` | `4 / 8 / 12 / 16 / 24 / 32px` | 间距层级 |
| `--text-xs` 至 `--text-xl` | `12 / 14 / 16 / 18 / 24 / 30px` | 字号层级 |
| `--radius-sm / md / lg` | `6 / 10 / 16px` | 圆角 |
| `--shadow-sm / md` | 见 tokens.css | 阴影层级 |
| `--max-width` | `768px`（桌面两栏时放宽） | 布局上限 |

**无障碍要求**：正文对比度 ≥ 4.5:1（`--color-text` 对 `--color-bg`）；交互元素有
`:focus-visible` 焦点环；图标按钮有 `aria-label`；遵循 `prefers-reduced-motion`。

## 组件契约

### MessageBubble

| 项 | 约定 |
|----|------|
| Props | `message: Message`（`role: "user" | "assistant" | "system"`、`content`、`created_at`） |
| 呈现 | 用户右对齐主色气泡，助手左对齐浅底气泡，`system` 居中弱化显示 |
| 行为 | 保留换行（`white-space: pre-line`）；不渲染 HTML / Markdown |

### ChatThread

| 项 | 约定 |
|----|------|
| Props | `messages: Message[]`、`isLoading?: boolean` |
| 呈现 | 空列表显示空状态文案（引导用户输入）；底部有滚动锚点 |
| 行为 | 新消息 / 加载态变化后自动滚动到底部；加载态显示「思考中」占位气泡 |

### ItineraryView / DayPlanCard / ActivityItem

| 项 | 约定 |
|----|------|
| Props | `itinerary: Itinerary | null` |
| 呈现 | 行程头显示目的地、起止日期、天数、人数；按「天」卡片分组；`ActivityItem` 显示类型图标、名称、起止时间、备注；`DayPlanCard` 显示住宿 |
| 行为 | `itinerary` 为 null 时不渲染；活动按 `start_time` 排序 |

`ActivityItem` 类型图标映射（内联 SVG，16–20px）：

- `attraction` → 地标
- `dining` → 餐饮
- `transport` → 交通
- `accommodation` → 住宿

### Composer

| 项 | 约定 |
|----|------|
| Props | `draft: string`、`onDraftChange`、`onSend`、`disabled?` |
| 呈现 | 文本输入 + 发送按钮；移动端吸底；`disabled` 时按钮置灰 |
| 行为 | 回车发送、Shift+Enter 换行；空内容不发送；发送过程中输入禁用 |

### ItineraryActions

| 项 | 约定 |
|----|------|
| Props | `onSave`、`onExport`、`hasItinerary: boolean` |
| 呈现 | 「保存行程」「导出行程」按钮，无行程时禁用 |
| 行为 | 成功后经 toast 反馈；导出提供复制与下载两种方式 |

### Toast

| 项 | 约定 |
|----|------|
| Props | `items: ToastItem[]`（`id`、`kind: "success" | "error"`、`message`） |
| 行为 | 自动消失；错误 toast 需说明发生了什么与如何恢复 |

## 状态与错误处理

- 加载中：`Composer` 禁用 + `ChatThread` 显示「思考中」占位，避免重复发送。
- 空状态：区分「尚未开始对话」（提示输入目的地）与「已对话但无行程」（提示继续追
  问）。
- 错误：`services/api.ts` 统一过滤非 2xx 并抛 `ApiError`；`ConversationPage` 捕获并映
  射为可读提示；不向用户暴露原始错误文本与堆栈。