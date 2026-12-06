# Bug Assessment: 行程卡片底部输入框与原有输入框重复冲突

- **Slug**: frontend-bug-2
- **Created**: 2026-12-05
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: medium

## Report (verbatim or summarized)

> 前端输出的最终计划卡片底部带有输入框，和原有输入框冲突

生成行程卡片后，卡片底部出现一个「调整」输入框（`FeedbackInput`），页面末尾还有一个原有的「发送」输入框（`Chat`），二者同时存在，功能重叠、可能造成混淆。

## Symptom

行程卡片展示后，页面同时存在两个文本输入框 + 两个提交按钮：卡片底部的「行程反馈 / 调整」与页面底部的「旅行需求 / 发送」。用户不知道该用哪个，且视觉/交互上互相冲突。

## Reproduction

1. 在对话中发送需求（如「去北京玩 3 天，预算 3000 元」），生成行程。
2. 观察页面：行程卡片内部出现一个输入框（placeholder「对行程提要求…」/ 按钮「调整」），页面底部原有的输入框（placeholder「例如：去北京玩 3 天…」/ 按钮「发送」）仍然存在。

## Suspected Code Paths

- `frontend/src/App.tsx:83` — `<ItineraryView … onFeedback={handleSend} />`：`onFeedback` 传入 `handleSend`，使行程卡片内部再渲染一个输入框，且与下方 `Chat` 的回调完全相同（两条输入路径走同一 submit）。
- `frontend/src/App.tsx:85` — `<Chat busy={busy} onSend={handleSend} />`：页面底部常驻的原有输入框。
- `frontend/src/components/ItineraryView.tsx:84` — `{onFeedback ? <FeedbackInput busy={busy} onSubmit={onFeedback} /> : null}`：卡片内部的条件输入框。
- `frontend/src/components/ItineraryView.tsx:25-28` — `Props` 中的可选 `onFeedback`。
- `frontend/src/components/FeedbackInput.tsx:27` — `aria-label="行程反馈"`。
- `frontend/src/components/Chat.tsx:27` — `aria-label="旅行需求"`。

## Root Cause Hypothesis

**置信度：高。** 前端同时保留了两条提交同一会话消息的输入通道：`App.tsx` 既在 `Chat` 常驻底部输入框，又给 `ItineraryView` 传 `onFeedback`，使卡片内嵌一个 `FeedbackInput`，且两者的回调都是 `_handleSend`。这是「协议 UI」与「会话 UI」的职责重叠，不是状态/逻辑 bug——两个输入框提交的实际上是一回事，纯粹是重复的界面入口。

## Proposed Remediation

**Preferred**：单一输入源，删除卡片内嵌输入框，只保留底部常驻的 `Chat` 输入框。

- `App.tsx`：不再向 `ItineraryView` 传 `onFeedback`（移除该 prop）。
- `ItineraryView.tsx`：移除组件内的 `<FeedbackInput …/>` 渲染，以及 `onFeedback` prop 和相关 import。
- `Chat.tsx`：已生成行程（`itinerary !== null`）时，把占位文案从「例如：去北京玩 3 天…」切换为「继续调整行程，如：把第二天的酒店换成更便宜、离地铁近的」，引导用户在同一个框里继续提反馈；发送语义不变（自然语言同上行动线）。

这样处理后，页面全程只有一个输入框 + 一个发送按钮，职责唯一，视觉不再冲突。

**Alternatives**：
- **保留卡片内嵌输入框、移除底部常驻框（仅在有行程时）**：输入框变成条件渲染；但在「澄清问题、尚无行程」时仍需一个输入框，会造成位置跳动，不如单一常驻框稳定。
- **两个都保留、仅改文案区分**：不去重，仅缓解认知负担；不解决重复入口的根本问题，不推荐。

**Files likely to change**：
- `frontend/src/App.tsx`
- `frontend/src/components/ItineraryView.tsx`
- `frontend/src/components/Chat.tsx`
- （可删可选）`frontend/src/components/FeedbackInput.tsx` —— 功能被 `Chat` 吸收后可移除，减少维护面

**Tests to add or update**：
- 组件测试：渲染 `ItineraryView`（不再传 `onFeedback`）后不再出现「行程反馈」输入框 / 「调整」按钮。
- 浏览器验证：行程存在时页面仅剩一个文本输入框与一个提交按钮。

## Risks & Considerations

- 语义不变：两个输入框提交的都是同一会话的自然语言消息，删除其一不影响后端协议（`POST /conversations/:id/messages`）。
- 若在 `ItineraryView` 中彻底删掉 `onFeedback` prop，需同步清理测试与下游引用，避免残留死代码。
- 纯 UI/交互改动，无数据迁移、无 API 破坏、无性能/安全影响。

## Open Questions

- [NEEDS CLARIFICATION] 反馈文案的期望提示措辞（例如占位文案是否需按「已生成 / 未生成」切换）—— 默认按 Preferred 方案处理。