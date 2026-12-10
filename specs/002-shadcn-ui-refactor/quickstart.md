# Quickstart：本地运行与验证

## 前置条件

- Node.js >= 22.19（与项目一致）
- 后端已按 001 的 quickstart 启动（`cd backend && npm run dev`，默认 `http://127.0.0.1:3000`）；前端重构不改变后端。

## 安装

```bash
cd frontend && npm install        # 已含 tailwind/shadcn/lucide/typography 等新依赖
```

## 运行

```bash
cd frontend && npm run dev        # Vite 默认 http://localhost:5173，/api 代理到 3000
```

## 质量门（宪法 V，必须先全绿）

```bash
cd frontend
npm run build                     # tsc --noEmit + vite build
npm test                          # vitest run
```

## 端到端验证（对应 spec 验收场景）

1. **生成行程**：打开 `http://localhost:5173`，输入「去北京玩 3 天，预算 3000 元」提交。
   - 预期：助手逐字流式回复；出现「行程 · 北京（3 天）」卡片，含按天分组的四类表格与当地预算/合计/跨城交通。（Story 1）
2. **继续调整**：追加「把第二天的酒店换成更便宜、离地铁近的」。
   - 预期：流式回复 + 卡片即时更新，未受影响部分不变。（Story 1）
3. **收起/展开**：点「收起行程」→ 表格隐藏、仅剩标题与预算摘要；点「展开行程」恢复。（Story 1）
4. **二次确认删除**：点「删除行程」→ 出现「确认删除/取消」；点「取消」还原；再点「删除行程」→「确认删除」→ 卡片消失。（Story 1）
5. **主题切换**：点头部明暗切换按钮 → 全站控件/背景/文字同步切换；刷新后仍保持所选主题；默认为浅色。（Story 2 / FR-011）
6. **视觉一致性**：逐一观察发送、收起/展开、删除、确认删除、取消、主题按钮与输入框，确认同类控件外观与 focus/hover/disabled 状态全站一致；删除类按钮与普通按钮有清晰区分。（Story 2）
7. **窄窗无溢出**：把浏览器/DevTools 视口缩到约 768px，页面无横向滚动，含多列的行程表格与操作按钮可读可点。（FR-009 / SC-005）
8. **无回退的既有 bug 守护**：确认行程卡片内无内嵌输入框/「调整」按钮；助手文本中的 Markdown 表格/列表/代码正常渲染；原始 HTML/`<script>` 不执行。（FR-001 / FR-007）

## 测试

```bash
cd frontend && npm test          # 含既有 ItineraryView/MessageBody 对等用例 + 新增主题切换用例
```

## 回归护栏说明

既有 `ItineraryView.test.tsx`、`MessageBody.test.tsx` 作为「功能对等」基线必须保持全绿；其依赖的可访问名/角色/DOM 形状契约见 `contracts/ui.md`，重构不得破坏（否则即失败，而非去改测试迁就）。