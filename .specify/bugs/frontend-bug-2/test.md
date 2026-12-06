# Bug Verification: 行程卡片底部输入框与原有输入框重复冲突

- **Slug**: frontend-bug-2
- **Tested**: 2026-12-05
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

「重复输入框」症状已在真实 Chromium 浏览器中验证消除：行程卡片出现后页面有且仅有一个文本输入框与一个提交按钮，且无卡片内嵌「行程反馈 / 调整」入口；唯一输入框的占位文案随行程状态切为「继续调整行程…」。组件测试、构建通过，且 bug-1（行程卡片生命周期）浏览器回归无破坏。

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| 症状复现（浏览器） | `node .specify/bugs/frontend-bug-2/verify-browser.mjs` | pass | **5 checks, 0 failed**（见下） |
| 修复新增/更新测试 | 前端 `npx vitest run`（`ItineraryView.test.tsx`） | pass | **2 passed**：含「不含重复输入框/调整按钮」 |
| 回归（bug-1 卡片生命周期） | `node .specify/bugs/frontend-bug-1/verify-browser.mjs` | pass | **4 checks, 0 failed**：反馈改走唯一 `Chat` 输入框，卡片更新仍正常 |
| 前端类型检查/构建 | `npm run build`（tsc --noEmit && vite build） | pass | 34 modules，built in ~200ms |

浏览器 5 项断言（真实 Chromium + 静态服务构建产物 + `page.route` 脚本化 SSE）：

1. 行程卡片出现后页面仅 1 个文本输入框 — PASS
2. 页面仅 1 个提交按钮 — PASS
3. 无卡片内嵌『行程反馈』输入框 — PASS
4. 无『调整』按钮 — PASS
5. 唯一输入框占位文案为『继续调整行程』 — PASS（`placeholder = 继续调整行程，如：把第二天的酒店换成更便宜、离地铁近的`）

## Output Excerpts

浏览器：

```
PASS  行程卡片出现后页面仅 1 个文本输入框
PASS  页面仅 1 个提交按钮
PASS  无卡片内嵌『行程反馈』输入框
PASS  无『调整』按钮
PASS  唯一输入框占位文案为『继续调整行程』
RESULT: 5 checks, 0 failed
```

前端测试：

```
 ✓ src/components/ItineraryView.test.tsx (2 tests)
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

bug-1 回归：

```
PASS  生成后行程卡片出现（含「故宫」）
PASS  反馈后卡片更新为新酒店
PASS  反馈后旧酒店项不再出现
PASS  澄清后行程卡片消失
RESULT: 4 checks, 0 failed
```

## Residual Risks

- 浏览器脚本用脚本化 SSE 驱动前端，未接入真实 DeepSeek LLM；本 bug 为纯前端 UI 层合同（单一输入源），无需真实后端即可确定，故不阻塞。
- `.feedback-input` 的无效 CSS 选择器仍残留在 `styles.css`（无引用），已在 `fix.md` 标记为后续清理项，不影响功能。

## Recommendation

关闭该 bug —— 「单一输入源」已在真实浏览器验证，无回归（bug-1 卡片流程正常）。