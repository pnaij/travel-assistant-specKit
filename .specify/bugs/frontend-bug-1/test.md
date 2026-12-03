# Bug Verification: 前端泄露 ```itinerary 原始块 + 行程卡片锁定不更新

- **Slug**: frontend-bug-1
- **Tested**: 2026-12-03
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

两个症状均已在其发生层被自动化验证——症状 1（原始 JSON 泄露）由后端集成测试覆盖真实 `runTurn → createFenceFilter` 路径，断言 `token` 流不含围栏与原始 JSON；症状 2（卡片生命周期）由新增的 Playwright 真实浏览器脚本覆盖（脚本化 SSE 驱动构建产物），验证「生成→出现、反馈→更新、澄清（`done` 携带 `itineraryId:null`）→消失」三条路径。此前因缺浏览器验证而给出的 `partial` 结论已随本次浏览器验证升级为 `verified`。

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| 症状 1 复现等价（生成） | 后端 `npx vitest run`（`generate.test.ts`） | pass | token 流不含 ```` ```itinerary ```` 与 `"destination"` |
| 症状 1 复现等价（调整） | 后端 `npx vitest run`（`adjust.test.ts`） | pass | 调整场景 token 流不含围栏与 `"hotel"` |
| 围栏过滤单元测试 | 后端 `npx vitest run`（`itinerary-fence.test.ts`） | pass | 跨 chunk 边界 / opener 被切开 / flush 尾部 |
| 后端回归（全量） | `npx vitest run` | pass | **27 passed（8 files）** |
| 后端类型检查 | `npx tsc -p tsconfig.json --noEmit` | pass | — |
| 前端回归 | `npx vitest run` | pass | **1 passed**（`ItineraryView.test.tsx`） |
| 前端构建/类型检查 | `npm run build` | pass | 35 modules，built in ~200ms |
| 症状 2 浏览器复现 | `node .specify/bugs/frontend-bug-1/verify-browser.mjs` | pass | **4 checks, 0 failed**（见下） |

症状 2 浏览器脚本的 4 项断言（真实 Chromium + 静态服务构建产物 + `page.route` 脚本化 SSE）：

1. 生成后行程卡片出现（含「故宫」） — PASS
2. 反馈后卡片更新为新酒店（「更便宜地铁酒店」） — PASS
3. 反馈后旧酒店项（「示例酒店」）不再出现 — PASS
4. 澄清轮（`done` 携带 `itineraryId:null`）后行程卡片消失 — PASS

## Output Excerpts

后端：

```
 Test Files  8 passed (8)
      Tests  27 passed (27)
```

前端：

```
 ✓ src/components/ItineraryView.test.tsx (1 test)
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

浏览器：

```
PASS  生成后行程卡片出现（含「故宫」）
PASS  反馈后卡片更新为新酒店
PASS  反馈后旧酒店项不再出现
PASS  澄清后行程卡片消失
RESULT: 4 checks, 0 failed
```

## Residual Risks

- 浏览器脚本用脚本化 SSE 驱动前端，未接入真实 DeepSeek LLM 做整链路 E2E（需真实 API key）；两处根因均已在各自发生层（后端过滤 / 前端状态）被覆盖，故不阻塞关闭。
- 前端 `isNewConversation` 分支（新会话开头 `setItinerary(null)`）为防御性逻辑，浏览器脚本未单独触发（该分支仅在页面首条消息、`itinerary` 本就为 `null` 时生效）。
- 流式围栏过滤按「尾部围栏」假设实现；若模型在围栏后继续输出可见文本将不再转发（已记录为后续项）。

## Recommendation

关闭该 bug —— 两个症状均已在其发生层经过自动化（含真实浏览器）验证，无回归。