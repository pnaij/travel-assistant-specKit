# Bug Assessment: 前端对话 View 显示原始 Markdown + 行程卡片无收起/删除入口

- **Slug**: frontend-bug-3
- **Created**: 2026-12-06
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: medium

## Report (verbatim or summarized)

> 当前前端服务有两个问题：
> 1. 输出的内容带有一些格式信息，对用户非常不友好
> 2. 行程卡片没办法收起或删除，非常影响观感

两个独立症状叠加导致阅读体验差：
- assistant 文本气泡把 LLM 返回的 Markdown（`**粗体**`、`- 列表`、含反引号的 `intercityTransport` 等）原样呈现。
- 行程卡片（按天表格占多数页面）没有任何收起/删除控制，长行程下来会把对话挤到很远的地方。

## Symptom

- **文本格式问题**：用户能看到原始的 `**…**`、`- `、以及尾部的代码字面量标记，像是文档源码而非 UI。
- **卡片没有收起/删除**：每份行程多块表格 + 预算表 + 跨城预算，没有关闭/折叠按钮；删除也只能后台接口。

[NEEDS CLARIFICATION] 用户提到「没办法删除」，后端 `DELETE /api/itineraries/:id` 早在 T030 已支持，前端无入口，是设计缺失而非能力缺失。

## Reproduction

1. 两路服务运行（后端 3000、前端 5173）。
2. 在 `Chat` 输入「杭州周末两天放松」，点发送。
3. 观察 assistant 气泡原始文本（含 `**粗体**`、`- 列表`）、出现行程卡片。
4. 行程卡片没有关闭/折叠按钮；删除入口只能后端 API 调用。

## Suspected Code Paths

- `frontend/src/App.tsx:74-78` — `message.text` 直接放进 `.message-body`；`white-space: pre-wrap` 不会渲染 markdown。
- `frontend/src/App.tsx:80-84` — `<ItineraryView itinerary={itinerary} />` 仅在非空时展示，无收起/删除 UI。
- `frontend/src/components/ItineraryView.tsx` — 静态组件：表格展示行程 + 预算 + 跨城，没有任何控制接口。
- `frontend/src/styles.css:53-59` — `.message-body` 仅 `white-space: pre-wrap` + 边框/圆角，无 `p/code/strong/pre` 子元素样式。
- `frontend/package.json` — 无 markdown renderer；运行时仅 react/react-dom。

## Root Cause Hypothesis

**置信度：高。** 两个症状是**纯前端 UI 缺失**，与后端协议无关。

- markdown：conversation text 来自 assistant 的 SSE `text_delta`，backend-bug-1 决策树重写后模型经常产出「假设、口径说明、标题、列表」等结构化文本，前端当作换行字符串原样显示，所以 `**`、`-`、反引号等以源码形式外漏。
- 卡片控制：`itinerary !== null ? render : hide` 是静态布尔，组件完全没有 collapsed/dismiss 状态与回调。

## Proposed Remediation

**Preferred**（最小、UI 层、不动后端协议）：

1. **渲染** — 引入 `react-markdown`（含 `remark-gfm`），新增 `MessageBody` 包装组件替换裸 `{message.text}`。React 默认转义，安全无 `dangerouslySetInnerHTML`。
2. **样式** — `styles.css` 补 `.markdown p/strong/ul/pre/code/h2` 字号/间距，`.markdown pre` 横向滚动。
3. **折叠** — `ItineraryView` 内部 `useState(collapsed)` + 头部「收起/展开」按钮（`aria-expanded` 联动），折叠时保留标题 + 预算摘要。
4. **删除** — `ItineraryView` 暴露 `onDelete?: (id: string) => void` prop；`App.tsx` 删除时**同时** `setItinerary(null)` + 调用 `deleteItinerary(id)`（复用已有 API helper）；卡片内做「确认删除？」二次点击防误删。
5. **键盘可达** — 顶部按钮均为 `type="button"` + `aria-label`。

**Alternatives**：用正则替换 `**bold**` 为 `<strong>`——对列表/代码块支持差，不推荐。`<details>/<summary>` 零 JS 但需 App 删除入口，不如显式按钮灵活。

**Files likely to change**：
- `frontend/src/App.tsx`
- `frontend/src/components/ItineraryView.tsx`
- `frontend/src/components/MessageBody.tsx`（新）
- `frontend/src/styles.css`
- `frontend/package.json`
- 测试：`ItineraryView.test.tsx`、新增 `MessageBody.test.tsx`

**Tests to add or update**：
- Markdown：`**粗体**` 渲染为 `<strong>`，无字面量星号
- ItineraryView：「收起」隐藏所有天数表格，标题与预算仍显示；「展开」还原
- ItineraryView：「删除」→ 确认态 → 二次点击触发 `onDelete(id)`

## Risks & Considerations

- 删除语义：必须真实调后端 `DELETE` 且不可恢复，因此做二次确认。
- 折叠不清除 itinerary id；`existingItinerary` 仍供跨轮调整。
- 无数据迁移、无 API 破坏；React 默认转义避免 XSS。
- 既有 frontend-bug-1 浏览器脚本（按「故宫」文本断言）受折叠不影响，除非用户主动收起。

## Open Questions

- [NEEDS CLARIFICATION] 折叠状态是否要持久化到 localStorage？本次不引入，纯 session 级。
