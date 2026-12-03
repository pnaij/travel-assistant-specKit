# Bug Fix: 前端泄露 ```itinerary 原始块 + 行程卡片锁定不更新

- **Slug**: frontend-bug-1
- **Fixed**: 2026-12-03
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

按评估的执行方案修复了两个根因：(1) 后端不再把 ```` ```itinerary ```` 协议围栏块泄漏到用户可见文本（SSE token 流与历史投影），但保留完整文本供解析；(2) 前端行程卡片引入生命周期语义，新会话开头或本轮未产出行程（`done` 携带 `itineraryId: null`）时清空/隐藏卡片。

## Changes

| File | Change | Notes |
|------|--------|-------|
| `backend/src/services/itinerary/itinerary.service.ts` | modified | 新增 `stripItineraryFence` 与 chunk 安全的 `createFenceFilter`；`runTurn` 的 `text_delta` 经过滤后再发 `token`，结束时 `flush` 尾部。展示过滤不影响 `extractItineraryJson` 的解析输入 |
| `backend/src/api/routes.ts` | modified | `projectMessages`（`GET /conversations/:id/messages`）用 `stripItineraryFence` 剥离历史文本中的围栏块 |
| `frontend/src/App.tsx` | modified | 新会话开头 `setItinerary(null)`；`onDone(null)` 时清空卡片，`onItinerary` 仍负责覆盖更新 |
| `frontend/src/components/ItineraryView.test.tsx` | modified | 类别断言改为精确文本（`🏨 酒店` 等），修复 `getByText(/酒店/)` 多重匹配导致的测试失败 |
| `backend/tests/unit/itinerary-fence.test.ts` | added | `stripItineraryFence` 与 `createFenceFilter` 的单元测试（含跨 chunk 边界） |
| `backend/tests/integration/generate.test.ts` | modified | 断言 token 文本不含围栏与原始 JSON 字段键 |
| `backend/tests/integration/adjust.test.ts` | modified | 同上，覆盖调整场景 |

## Diff Highlights

流式过滤核心（进入围栏即停止转发，opener 前缀暂扣到 chunk 边界安全）：

```ts
if (earliest >= 0) {
  const visible = held.slice(0, earliest);
  held = "";
  latched = true;
  return visible;
}
const hold = partialOpenerSuffixLength(held);
const visible = held.slice(0, held.length - hold);
held = held.slice(held.length - hold);
return visible;
```

前端卡片生命周期：

```tsx
const isNewConversation = conversationId === null;
if (isNewConversation) setItinerary(null);
// ...
onDone: (itineraryId) => {
  if (itineraryId === null) setItinerary(null);
},
```

## Tests Added or Updated

- `backend/tests/unit/itinerary-fence.test.ts::stripItineraryFence` — 剥离围栏、保留围栏外文本
- `backend/tests/unit/itinerary-fence.test.ts::createFenceFilter` — 跨 chunk 边界、opener 被切开、无围栏 flush 尾部
- `backend/tests/integration/generate.test.ts` — token 流不含 ```` ```itinerary ```` 与 `"destination"`
- `backend/tests/integration/adjust.test.ts` — 调整场景 token 流不含围栏与 `"hotel"`
- `frontend/src/components/ItineraryView.test.tsx` — 类别精确断言

## Local Verification

- 后端 `npx tsc -p tsconfig.json --noEmit` → 通过
- 后端 `npx vitest run` → **27 passed (8 files)**
- 前端 `npx vitest run` → **1 passed**
- 前端 `npm run build`（tsc --noEmit && vite build）→ **通过**

## Deviations from Assessment

- 流式过滤按「尾部围栏」假设实现（进入围栏后即锁存丢弃，不再恢复转发）。这与系统提示词「末尾单独输出围栏块」的约定一致；若未来模型在围栏后再输出可见文本，需在 `createFenceFilter` 增加「闭合后恢复」状态。评估中的该注意事项已在 `fix.md` 记录而非忽略。
- 前端 `done(null)` 清空逻辑仅对新产生「无行程」的轮次生效；调整场景下 `done` 携带既有 `itineraryId`（非 null），卡片保持展示，符合预期。

## Follow-ups

- 若后续系统提示词允许围栏后继续有可见文本，扩展 `createFenceFilter` 支持闭合围栏后恢复转发。
- 前端未实现「历史行程列表 → 继续调整」的入口（依赖 `POST /conversations` 的 `itineraryId` 扩展字段），可在后续路由 UI 中接入。