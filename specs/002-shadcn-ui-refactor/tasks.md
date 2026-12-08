# Tasks: 前端展示层 shadcn/ui 重构

**Input**: Design documents from `specs/002-shadcn-ui-refactor/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: 既有 `ItineraryView.test.tsx` / `MessageBody.test.tsx` 作为「功能对等」回归基线必须保持全绿（spec SC-006）；新增主题切换用例（spec SC-007）。均对应宪法 V。

**Organization**: 任务按用户故事分组（US1 功能对等 → US2 统一视觉与主题切换 → US3 可维护组件体系），每个故事可独立验收。

## Format: `[ID] [P?] [Story] Description`

- **[P]**：可并行（不同文件、无未完成依赖）
- **[Story]**：所属用户故事（US1/US2/US3）
- 描述中给出确切文件路径

## Path Conventions

web-app 前端：`frontend/src/`；shadcn 组件约定位于 `frontend/src/components/ui/`；`@/` 映射到 `frontend/src/`。

---

## Phase 1: Setup（共享基础设施）

**Purpose**: 引入 Tailwind CSS 4 与 shadcn/ui，建立主题 token 与组件基座（无业务行为变化）。

- [X] T001 在 `frontend/package.json` 新增依赖（`tailwindcss`、`@tailwindcss/vite`、`@tailwindcss/typography`，外加 `clsx`、`tailwind-merge`、`class-variance-authority`）；在 `frontend/vite.config.ts` 注册 `@tailwindcss/vite` 插件并加 `resolve.alias`（`@` → `src`）；在 `frontend/tsconfig.json` 增设 `baseUrl` 与 `paths["@/*"]`
- [X] T002 [P] 创建 `frontend/src/index.css`：`@import "tailwindcss"` + `@plugin "@tailwindcss/typography"` + shadcn 中性 `:root` / `.dark` 主题变量与 `@custom-variant dark`（颜色/圆角/间距/字体 tokens 单一来源，见 plan.md 与 research.md R1/R2）
- [X] T003 [P] 创建 `frontend/src/lib/utils.ts`（`cn()`，基于 clsx + tailwind-merge）；创建 `frontend/components.json`（style=`new-york`，baseColor 中性，rsc=false）
- [X] T004 用 shadcn 生成基础组件到 `frontend/src/components/ui/`：`button.tsx`、`input.tsx`、`card.tsx`、`table.tsx`、`badge.tsx`（含其 radix/lucide 依赖；依赖 T002 的 token 与 T003 的 `cn`）

---

## Phase 2: Foundational（阻塞前提）

**Purpose**: 主题基础设施与 Tailwind 生效——所有用户故事的前置。

**⚠️ CRITICAL**: 完成前不得开始任何用户故事。

- [X] T005 创建 `frontend/src/components/theme-provider.tsx`：React Context 管理 `theme`（`light`/`dark`，默认 `light`），读写 `localStorage`，初始化/切换时在 `<html>` 上增删 `.dark`，暴露 `theme`/`setTheme`/`toggleTheme`
- [X] T006 在 `frontend/src/main.tsx` 增加 `import "./index.css"`（**先保留** `./styles.css`，于 US3 移除），并用 `ThemeProvider` 包裹 `<App/>`

**Checkpoint**: Tailwind 与主题机制就绪、构建可过；用户故事可开始（旧组件仍由 styles.css 撑样式，US1 逐一切换）。

---

## Phase 3: User Story 1 - 现有功能行为完全保留（功能对等）(Priority: P1) 🎯 MVP

**Goal**: 用 shadcn/ui + Tailwind 重构现有组件，全部用户可见功能与交互行为零差异。

**Independent Test**: 运行既有 `npm test`（ItineraryView/MessageBody 用例全绿）+ `npm run build`，并手动走查「生成行程 → 流式回复 → 行程卡片 → 收起/展开 → 二次确认删除 → 继续调整」，行为与结果与重构前一致。

### Implementation for User Story 1

- [X] T007 [P] [US1] 重构 `frontend/src/components/Chat.tsx`：`<input>` → `<Input>`、`<button>` → `<Button>`；保留占位文案切换（需求/继续调整）、busy 与空值禁用态、`aria-label="旅行需求"`、`onSend` 契约（可访问契约见 `contracts/ui.md`）
- [X] T008 [P] [US1] 重构 `frontend/src/components/MessageBody.tsx`：保留 react-markdown + remark-gfm（不启 raw HTML），正文容器改 `prose`（含 dark 变体），保持强/列表/代码/标题/脚本过滤的 DOM 输出（契约见 `contracts/ui.md`）
- [X] T009 [P] [US1] 重构 `frontend/src/components/ItineraryView.tsx`：`<section>` → `<Card>`、`<table>` → `<Table>`、按钮 → `<Button>`；保留「收起/展开（含 `aria-expanded`）、二次确认删除（确认删除/取消）、`aria-label="删除行程"`、`aria-label="行程"`」、按天分组、费用列右对齐（契约见 `contracts/ui.md`）
- [X] T010 [US1] 重构 `frontend/src/App.tsx`：单列布局改 Tailwind utility、头部样式规范化、消息气泡/卡片排版；保留 `aria-live="polite"`、busy/流式/itinerary 状态逻辑与 `handleSend`/`handleDeleteItinerary` 语义不变（依赖 T007/T008/T009）
- [X] T011 [US1] 运行 `cd frontend && npm test` 与 `npm run build`，确认 TS strict 通过且既有 ItineraryView/MessageBody 用例原位全绿（对等基线，spec SC-006）

**Checkpoint**: 用户故事 1 完成——功能与重构前对等，且 Tailwind 样式已接管（styles.css 仍并存）。

---

## Phase 4: User Story 2 - 统一一致的视觉与交互风格（主题切换）(Priority: P2)

**Goal**: 支持浅色/深色手动切换（默认浅色），全站控件外观与交互状态一致，约 768px 无横向溢出。

**Independent Test**: 点击头部明暗按钮全站同步切换、刷新后保持；逐类观察按钮/输入/表格/卡片状态一致；DevTools 缩到约 768px 无横向滚动。

### Implementation for User Story 2

- [X] T012 [US2] 创建 `frontend/src/components/theme-toggle.tsx`：`<Button variant="ghost" size="icon">` + lucide `Sun`/`Moon` 图标，调用 ThemeProvider 切换，带可访问 `aria-label`（明暗切换）
- [X] T013 [US2] 在 `frontend/src/App.tsx` 头部挂载 `ThemeToggle`（依赖 T012）
- [X] T014 [P] [US2] 新增 `frontend/src/components/theme-toggle.test.tsx`：断言默认浅色、点击后 `<html>` 含 `.dark`、localStorage 持久化（spec SC-007）
- [X] T015 [US2] 视觉一致性与响应式走查/微调 `frontend/src/App.tsx` 与 `frontend/src/components/ItineraryView.tsx`：浅色+深色下按钮/输入/表格/卡片的 focus/hover/disabled 状态一致、删除类按钮与普通按钮有区分；约 768px 视口无横向滚动（必要时对表格加响应式处理，不触碰数据）

**Checkpoint**: 用户故事 1 与 2 均可独立工作；明暗主题与视觉一致性达成。

---

## Phase 5: User Story 3 - 可维护的统一组件体系 (Priority: P3)

**Goal**: 所有控件统一来自 `components/ui/` 与 `index.css` token，删除手写 `styles.css`。

**Independent Test**: 核对组件清单（data-model.md「展示组件模型」）无残留手写样式、`styles.css` 已删除；新增同类控件无需手写自定义样式即可获得一致外观。

### Implementation for User Story 3

- [X] T016 [US3] 清点 `frontend/src` 中残留的手写 CSS 类名（对照 `data-model.md` 的组件映射），将仍依赖 `styles.css` 的样式迁移到 Tailwind utility 或 `components/ui/` 组件
- [X] T017 [US3] 从 `frontend/src/main.tsx` 移除 `import "./styles.css"` 并删除 `frontend/src/styles.css`（依赖 T016 完成后无残留引用）
- [X] T018 [US3] 核对视觉规范单一来源：颜色/圆角/间距/字体均来自 `frontend/src/index.css` tokens，无散落硬编码色值/半径

**Checkpoint**: 全部用户故事独立可用；手写样式已收敛为统一组件 + token 体系。

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: 全量验证与收尾。

- [X] T019 运行 `cd frontend && npm run build && npm test`，并按 `quickstart.md` 的 8 项端到端对等清单人工核验（流式/卡片/收起展开/二次确认删除/主题/视觉一致性/768px/既有 bug 守护）
- [ ] T020 [P] （可选）用仓库已有 `@playwright/test` 补一条明暗对比 + 约 768px 窄窗的冒烟脚本，放置于前端测试目录并随 CI/手动运行

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup（Phase 1）**：无依赖，立即开始。
- **Foundational（Phase 2）**：依赖 Setup；**阻塞所有用户故事**。
- **User Stories（Phase 3–5）**：均依赖 Foundational 完成。US2/US3 依赖 US1 的组件到位，故按 P1 → P2 → P3 顺序推进。
- **Polish（Phase 6）**：依赖所有目标故事完成。

### User Story Dependencies

- **US1（P1）**：Foundational 后可开始；无其他故事依赖。
- **US2（P2）**：依赖 Foundational + US1 的组件与 App 结构（主题切换挂载点）。
- **US3（P3）**：依赖 US1/US2 完成后，才可安全移除 styles.css。

### Within Each User Story

- 组件迁移在 US1 内按文件并行（T007/T008/T009），App 汇总（T010）后统一跑测试门（T011）。
- 主题组件（T012）→ 挂载（T013）→ 测试（T014）→ 视觉/响应式走查（T015）。
- 核心实现先行，集成收尾，每个故事 checkpoint 前必须绿。

### Parallel Opportunities

- Setup 中 T002/T003 可并行。
- US1 中 T007/T008/T009 三个组件文件可并行；T010 汇聚。
- US2 中 T014（测试）可与 T012/T013 并行编写（不同文件）。

---

## Parallel Example: User Story 1

```bash
# 三个组件文件并行（互不依赖）：
Task: "重构 frontend/src/components/Chat.tsx（Input + Button，保留 aria/文案切换）"
Task: "重构 frontend/src/components/MessageBody.tsx（prose + react-markdown，保留 DOM 输出）"
Task: "重构 frontend/src/components/ItineraryView.tsx（Card + Table + Button，保留 aria/二次确认删除）"

# 再串行：
Task: "重构 frontend/src/App.tsx（Tailwind 布局，状态逻辑不变）"
Task: "cd frontend && npm test && npm run build（对等门）"
```

---

## Implementation Strategy

### MVP First（仅 US1）

1. 完成 Phase 1 Setup 与 Phase 2 Foundational。
2. 完成 Phase 3 US1。
3. **STOP 并验证**：运行既有测试 + 手动对等清单。
4. 此时「对等重构」即达成，可先行交付/演示。

### Incremental Delivery

1. Setup + Foundational → 基座就绪。
2. 加 US1 → 独立验证 → 交付（MVP：功能对等 + Tailwind 样式接管）。
3. 加 US2 → 独立验证 → 交付（主题切换 + 视觉一致性）。
4. 加 US3 → 独立验证 → 交付（统一组件体系、删除 styles.css）。
5. 每个故事增量递进，不破坏已交付故事。

### Parallel Team Strategy

单人顺序执行即可；若有两人，可一名做 US1 的组件迁移（T007–T010），另一名并行准备 Setup/Foundational 的验证脚本与 US2 的主题测试（T014），但组件迁移与删除 styles.css（T017）不得并行。

---

## Notes

- [P] 任务=不同文件、无未完成依赖；[Story] 标注故事归属以追踪。
- 可访问名/角色/DOM 形状契约以 `contracts/ui.md` 为准；后端契约冻结见 `contracts/api.md`（本特性不改）。
- 数据模型零变更（`data-model.md`），无新增受约束字段需引用；字段语义沿用 001 规格。
- 既有测试作为「对等」护栏，重构若使其失败属回归，应修实现而非迁就测试。
- 每个 checkpoint 前运行 `npm test` + `npm run build` 保持绿。