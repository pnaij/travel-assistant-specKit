# Bug Verification: 前端 Markdown 源码外漏 + 行程卡片不可收起/删除

- **Slug**: frontend-bug-3
- **Tested**: 2026-12-06
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

两个症状均已在其发生层通过自动化心无桨实在真实浏览器中验证消除：
- assistant 文本气泡经 `react-markdown` + `remark-gfm` 渲染，`<strong>/<code>/<h2>/<ul><li>` 等真实 DOM 元素被创建，字面 `**`、`- ` 不再可见。
- `ItineraryView` 头部新增「收起/展开」按钮 + 「删除行程/确认删除」二次确认按钮；折叠后天数表格被隐藏、标题仍显示，删除同时调后端 DELETE。
无回退，既有 frontend-bug-1 与 frontend-bug-2 浏览器脚本仍绿。

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| 浏览器复现（修复后） | `node .specify/bugs/frontend-bug-3/verify-browser.mjs` | pass | **14 checks, 0 failed**（见下） |
| 修复新增/更新单测 | `frontend npx vitest run`（ItineraryView + MessageBody） | pass | **12 passed** |
| 前端回归（bug-1） | `node .specify/bugs/frontend-bug-1/verify-browser.mjs` | pass | **4 checks** |
| 前端回归（bug-2） | `node .specify/bugs/frontend-bug-2/verify-browser.mjs` | pass | **5 checks** |
| 类型检查 / 构建 | `frontend npm run build`（tsc --noEmit && vite build） | pass | 285 modules |
| 后端全量测试 | `backend npx vitest run` | pass | **34 passed** |

浏览器 14 项断言（真实 Chromium + 脚本化 SSE，`page.route` 注入 markdown 版本答案与 itinerary + done）：

Markdown 渲染：
1. assistant 文本不再含字面「**」 — PASS
2. assistant 文本不再含字面行首 `- ` — PASS
3. `<strong>` 元素被 react-markdown 创建 — PASS
4. inline code `<code>intercityTransport</code>` 渲染 — PASS
5. 标题 h1/h2 生成 — PASS
6. `<ul><li>` 列表包含「故宫」「长城」 — PASS

折叠与展开：
7. 默认 `table` 数量 > 0 — PASS
8. 点击「收起行程」后天数表格隐藏（`table` = 0） — PASS
9. 按钮切换为「展开行程」 — PASS
10. `aria-expanded="false"` — PASS
11. 折叠后标题「行程 · 北京（2 天）」仍显示 — PASS
12. 再次点击「展开行程」表格恢复 — PASS

删除：
13. 「删除行程 → 确认删除」后 `.itinerary` 元素彻底消失 — PASS
14. 后端 `DELETE /api/itineraries/<id>` 被调用恰好一次且路径包含此 id — PASS

## Output Excerpts

```
PASS  assistant 文本不再含字面「**」星号
PASS  assistant 文本不再含字面 `- `列表源码开头
PASS  markdown `<strong>` 元素已生成
PASS  markdown `<code>intercityTransport</code>` 已渲染
PASS  markdown 标题元素已生成
PASS  markdown `<ul><li>` 列表已渲染
PASS  折叠前有表格
PASS  点击「收起行程」后表格隐藏
PASS  按钮切换为「展开行程」
PASS  aria-expanded=false
PASS  折叠后标题「行程 · 北京（2 天）」仍显示
PASS  点击「展开行程」后表格再现
PASS  删除后行程卡片消失
PASS  后端 DELETE 被调用一次，路径正确
RESULT: 14 checks, 0 failed
```

测试：

```
frontend 12 passed (2 files)
backend  34 passed (11 files)
typecheck via vite build (tsc --noEmit): pass
```

回归：

```
frontend-bug-1 → 4 checks, 0 failed
frontend-bug-2 → 5 checks, 0 failed
```

## Residual Risks

- 浏览器脚本以脚本化 SSE 驱动前端；未接真实模型，但本 bug 为纯前端 UI（markdown 渲染与折叠/删除）— SSE 即后端协议行为，预计真实 LLM 下效果一致。
- 删除后的 **持久关联**（按 id 跨会话调整）：卡片消失意味着当前会话也丢了 `existingItinerary`；后续接 `POST /messages` 会被视作「新话题模型可能想重新生成」，但用户主动删行程属预期清空。如需保留关联可避免 localDelete，改为独立「关闭本次显示，但不删数据」分叉 UI（future）。
- 折叠为 session-local（未引入 localStorage）；评估中已明确此项 conformant。

## Recommendation

关闭该 bug —— 两个症状均经真实 Chromium 验证 + 既有回归未破坏。
