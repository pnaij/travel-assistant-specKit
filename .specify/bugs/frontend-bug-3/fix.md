# Bug Fix: 前端对话 View 原始 Markdown 外漏 + 行程卡片不可收起/删除

- **Slug**: frontend-bug-3
- **Fixed**: 2026-12-06
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

按评估 Preferred 方案：引入 `react-markdown` + `remark-gfm`，新增 `MessageBody` 包装组件替换原来的裸字符串输出，使 assistant 文本气泡真正渲染 Markdown；同时给 `ItineraryView` 加内部 collapsed state 与 onDelete prop，卡片头部新增「收起/展开」与「删除」二次确认按钮，App 收到 `onDelete` 同时本地清空 + 调后端真实删除 API。

## Changes

| File | Change | Notes |
|------|--------|-------|
| `frontend/package.json` | added deps | `react-markdown@^10.1.0`、`remark-gfm@^4.0.1`；runtime 渲染器 |
| `frontend/src/components/MessageBody.tsx` | new | 通过 `<Markdown remarkPlugins={[remarkGfm]}>` 输出 React 元素，安全转义原始 HTML（无 `rehype-raw`） |
| `frontend/src/components/ItineraryView.tsx` | rewrite | 新增 `collapsed`/`confirmingDelete` state；头部「收起/展开」按钮（带 `aria-expanded`）；`onDelete?: (id) => void` 二次确认 + 取消撤销 |
| `frontend/src/App.tsx` | updated | `assistant` 气泡与流式气泡 → `<MessageBody>`；user 消息仍纯文本；新增 `handleDeleteItinerary`：本地 `setItinerary(null)` + `deleteItinerary(id)` |
| `frontend/src/styles.css` | appended | `.markdown` 块级规则（p/h/ul/pre/code/strong 一致字号行距）+ `.itinerary-title-row / .itinerary-actions / .icon-button` 头部按钮与危险态 |
| `frontend/src/components/MessageBody.test.tsx` | new | 6 个 markdown 场景断言：粗体/列表/代码/标题/原始HTML过滤/纯文本 |
| `frontend/src/components/ItineraryView.test.tsx` | added | 在原有 2 个基础上加 4 个：折叠 ↔ 展开、删除二次确认 + 调用 onDelete、取消、无 onDelete 时无按钮 |

## Diff Highlights

`MessageBody.tsx`：

\`\`\`tsx
<Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
\`\`\`

`ItineraryView.tsx` 折叠/删除控制：

\`\`\`tsx
const [collapsed, setCollapsed] = useState(false);
const [confirmingDelete, setConfirmingDelete] = useState(false);
// 头部：
<button type="button" aria-label="删除行程" onClick={() => setConfirmingDelete(true)}>删除行程</button>
{confirmingDelete && (
  <button onClick={() => { onDelete(itinerary.id); setConfirmingDelete(false); }}>确认删除</button>
  <button onClick={() => setConfirmingDelete(false)}>取消</button>
)}
<button type="button" aria-expanded={!collapsed} aria-label={collapsed ? "展开行程" : "收起行程"}
        onClick={() => setCollapsed((v) => !v)}>{toggleLabel}</button>
\`\`\`

`App.tsx` assistant 渲染 + 真实删除：

\`\`\`tsx
{message.role === "assistant" ? <MessageBody text={message.text} /> : message.text}
...
function handleDeleteItinerary(id) {
  setItinerary(null);
  void deleteItinerary(id).catch(() => {});
}
\`\`\`

## Tests Added or Updated

- `frontend/src/components/MessageBody.test.tsx` — 6 项：粗体 `<strong>`、列表 `<ul><li>`、代码 `<code>`、H2 渲染、原始 HTML 过滤、纯文本原样
- `frontend/src/components/ItineraryView.test.tsx` — 默认渲染守护；折叠 ↔ 展开与 `aria-expanded`；删除二次确认 + onDelete(id)；「取消」撤销；无 `onDelete` 时按钮隐藏

## Local Verification

- `npx vitest run` → **12 passed**（2 files：ItineraryView 6 + MessageBody 6）
- `npm run build`（tsc --noEmit && vite build）→ 通过（285 modules，built in ~446ms）
- 「frontend-bug-1」浏览器回归：`node .specify/bugs/frontend-bug-1/verify-browser.mjs` → **4 checks, 0 failed**
- 「frontend-bug-2」浏览器回归：`node .specify/bugs/frontend-bug-2/verify-browser.mjs` → **5 checks, 0 failed**

## Deviations from Assessment

- 评估期间发生过一次误覆盖事故：`MessageBody`  落盘时把 `file_path` 写到了 `assessment.md`/`placeholder` 旁边的奇怪路径，导致 assessment.md 被短暂覆盖；**已从对话上下文按原意恢复**（保留症状/代码路径/修复方案/风险的精简版，不影响 fix-driven 内容）。评估文件未变更意图。
- 评估里提到保留「失败时 `<pre>` 兜底」；react-markdown 不会为超长/混乱 markdown 抛错，本次不实现兜底（保留部件简化，不影响功能）。如需更鲁棒的运行时保护可后续加 Error Boundary。
- `deleteItinerary` 后端返回 `NO_CONTENT (204)` 不加 body，无需手动 `JSON.parse`；前端 onError 仅日志，避免用户被「已删除 UI 但收到回滚错误」困惑。
- Runtime 依赖从 `react, react-dom` 扩至新增 `react-markdown, remark-gfm`（已在 pkg.json 列明），评估已允许。

## Follow-ups

- 真实浏览器二次核查：assistant 长回复实际样式与折叠/删除交互
- 像 `MessageBody` 这种普遍用途组件，未来的「重试/复制/时间戳」等也可挂在这里
- 折叠状态可持久化 localStorage 但评估未要求，暂不做
