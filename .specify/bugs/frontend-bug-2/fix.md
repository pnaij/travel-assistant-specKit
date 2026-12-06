# Bug Fix: 行程卡片底部输入框与原有输入框重复冲突

- **Slug**: frontend-bug-2
- **Fixed**: 2026-12-05
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

按评估的 Preferred 方案改为「单一输入源」：删除行程卡片内嵌的 `FeedbackInput` 输入框，只保留底部常驻的 `Chat` 输入框，并在已有行程时把占位文案切为「继续调整行程」引导用户在同一框里提反馈。发送语义不变（仍是同一会话的自然语言消息，无 API 变化）。

## Changes

| File | Change | Notes |
|------|--------|-------|
| `frontend/src/components/ItineraryView.tsx` | removed `onFeedback` prop、内嵌 `<FeedbackInput>` 渲染、import，以及随之变为未使用的 `busy` prop | 行程卡片不再包含输入框/按钮 |
| `frontend/src/App.tsx` | modified | 移除传给 `ItineraryView` 的 `onFeedback`/`busy`；向 `Chat` 传 `hasItinerary={itinerary !== null}` |
| `frontend/src/components/Chat.tsx` | modified | 新增 `hasItinerary` prop，按是否已有行程切换占位文案 |
| `frontend/src/components/FeedbackInput.tsx` | deleted | 功能被 `Chat` 吸收，无残留引用 |
| `frontend/src/components/ItineraryView.test.tsx` | added test | 断言行程卡片内不含输入框/「调整」按钮 |

## Diff Highlights

`ItineraryView.tsx`：删除卡片内嵌输入框

```tsx
// 删除 import FeedbackInput；删除 Props.onFeedback / Props.busy；
// 删除尾部：
- {onFeedback ? <FeedbackInput busy={busy} onSubmit={onFeedback} /> : null}
```

`Chat.tsx`：占位文案随行程状态切换

```tsx
const REQUEST_PLACEHOLDER = "例如：去北京玩 3 天，预算 3000 元";
const FEEDBACK_PLACEHOLDER = "继续调整行程，如：把第二天的酒店换成更便宜、离地铁近的";
// ...
placeholder={hasItinerary ? FEEDBACK_PLACEHOLDER : REQUEST_PLACEHOLDER}
```

`App.tsx`：

```tsx
{itinerary ? <ItineraryView itinerary={itinerary} /> : null}
<Chat busy={busy} onSend={handleSend} hasItinerary={itinerary !== null} />
```

## Tests Added or Updated

- `frontend/src/components/ItineraryView.test.tsx::不含重复的输入框/调整按钮` — 锁定单一输入源，防止重复输入框回归

## Local Verification

- `npx vitest run` → **2 passed**（`ItineraryView.test.tsx`）
- `npm run build`（tsc --noEmit && vite build）→ 通过（34 modules，built in ~200ms）

## Deviations from Assessment

- 一并移除了 `ItineraryView` 的 `busy` prop：删除内嵌 `FeedbackInput` 后 `busy` 已无使用，触发 TypeScript `noUnusedLocals`，故连带清理（UI 对外契约从 `onFeedback/busy` 收敛为仅 `itinerary`）。
- 清理了孤立的 `.feedback-input` CSS 选择器：`styles.css` 中对应样式不再被引用，但评估未要求改动 CSS，暂保留（无效用，可在后续清理）。

## Follow-ups

- 删除遗留的 `.feedback-input` CSS 声明（已无引用）。
- 浏览器层复现验证（行程卡片存在时页面仅剩一个输入框 + 一个提交按钮）留待 `/speckit-bug-test` 执行。