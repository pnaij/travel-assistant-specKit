---
description: "Task list for feature implementation"
---

# Tasks: 侧边栏布局与生成交互（多视图导航修复 · Rev 2）

**Input**: Design documents from `/specs/004-multi-page-navigation/`

**Prerequisites**: plan.md（已含技术栈与目录结构）、spec.md（4 个用户故事）、research.md（R1–R10）、data-model.md（View / GenerationPhase / ItineraryIndexEntry）、contracts/（itinerary-api、frontend-views、chat-streaming）

**Tests**: 宪法 V（可验证性）要求关键路径具备自动化测试；本清单在各故事内以「测试先行」顺序列出测试任务。

**现状说明**: 工作区已存在 Rev 1 增量（多视图外壳、`Nav.tsx`、`views/`、后端 `days` 富化、前端 `ItinerarySummary.days`）。本清单以「达成 Rev 2 目标状态」为准：凡已实现者聚焦接线/校验，凡 Rev 2 新增者（侧边栏、思考中、打断）为新任务。

**Organization**: 按用户故事分组；每故事可独立实现、独立测试、独立交付。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行（不同文件、无未完成任务依赖）
- **[Story]**: 所属用户故事（US1–US4）
- 描述含确切文件路径；受约束字段引用 `data-model.md` 的 `实体.字段`（见下）

---

## Phase 1: Setup（Shared Infrastructure）

**Purpose**: 确认依赖与脚本就绪（无新增运行时依赖）。

- [X] T001 在仓库根 / `backend/` / `frontend/` 执行 `npm install`，确认 `@earendil-works/pi-agent-core`、React 18、Tailwind 4、Vitest 均已就绪，并核对 `package.json` 的 `backend:dev`/`frontend:dev`/`backend:test`/`frontend:test`/`frontend:build`/`lint` 脚本存在（本功能不引入新依赖）。

---

## Phase 2: Foundational（Blocking Prerequisites）

**Purpose**: 所有用户故事共用的类型基建。**⚠️ 完成前不得开始任何用户故事。**

- [X] T002 [P] 在 `frontend/src/types.ts` 新增 `export type GenerationPhase = "idle" | "thinking" | "streaming"`，枚举值以 `data-model.md` § `GenerationPhase` 为准（`busy = thinking | streaming`，由该类型推导，不新增布尔）。

**Checkpoint**: 类型基建就绪，可开始各用户故事。

---

## Phase 3: User Story 1 - 左侧边栏布局与导航 (Priority: P1) 🎯 MVP

**Goal**: 登录后采用左侧边栏布局：边栏承载「聊天」「我的行程」入口、当前用户会话列表，底部固定账户操作；主内容区一次只显示一个视图，切换不重叠。

**Independent Test**: 登录后可见左侧边栏（入口、会话列表、底部「修改密码/登出」等）；点击入口切换视图不重叠；点击会话跳入聊天并打开该会话。

### Tests for User Story 1 ⚠️

> 先写测试，确认其在实现前失败。

- [X] T003 [P] [US1] 侧边栏组件测试：断言「聊天」「我的行程」入口渲染与 `aria-current` 高亮、会话列表与「新建会话」渲染、`onNavigate` 回调，在 `frontend/src/components/nav/Sidebar.test.tsx`（可由 `Nav.test.tsx` 改造命名）。
- [X] T004 [P] [US1] App 侧边栏与单一视图测试：断言侧边栏存在、切换视图后聊天内容隐藏不叠置（`新建会话` 随之卸载/隐藏）、边栏会话列表可见，改 `frontend/src/App.test.tsx`。

### Implementation for User Story 1

- [X] T005 [US1] 将 `frontend/src/components/nav/Nav.tsx` 改造为左侧边栏 `frontend/src/components/nav/Sidebar.tsx`：自上而下「品牌/当前账号」「导航入口（聊天、我的行程）」「会话列表槽位」「底部账户操作插槽」，保留 `ViewController` 枚举与 `onNavigate`；`View` 枚举值以 `data-model.md` § `View.id` 为准（`itinerary-detail` 视为「我的行程」激活态）。
- [X] T006 [US1] 提升会话状态：在 `frontend/src/App.tsx` 单点持有 `conversations` / `conversationId` 与 `handleNewConversation` / `openConversation`，下发给 `Sidebar` 与 `ChatView`；`ChatView`（`frontend/src/views/ChatView.tsx`）改为受控选中态，仍自持消息/流式/行程/生成态（见 research R2）。
- [X] T007 [US1] 在 `frontend/src/App.tsx` 改为两栏 `flex` 布局（左侧固定宽度侧边栏 + 右侧 `flex-1` 主内容区），主内容区一次只渲染一个视图；`ChatView` 继续以 `hidden` 常驻挂载保活（research R8 / FR-014）。
- [X] T008 [P] [US1] 适配 `frontend/src/components/SessionList.tsx` 供侧边栏使用：纵向可滚动列表 + 「新建会话」入口，过长列表不挤压底部操作区（会话摘要仅日期，不携带目的地，符合 `contracts/itinerary-api.md` § GET /api/conversations 的隐私约束）。
- [X] T009 [US1] 底部账户操作落位：在 `Sidebar.tsx` 底部渲染「修改密码」「登出」「主题切换」（全用户可见），改密/登出跳转沿用 `useAuth` 既有链路（research R9）；「用户管理」入口留待 US4 做角色条件渲染。
- [X] T010 [US1] 窄屏响应式：在 `frontend/src/components/nav/Sidebar.tsx` + `App.tsx` 令侧边栏在 375px 下折叠为可触达抽屉/汉堡形态（含遮罩层），展开后仍可导航与选择会话（SC-006）。

**Checkpoint**: 侧边栏布局 + 单视图切换可用，US1 可独立验收。

---

## Phase 4: User Story 2 - 生成过程可感知与可打断 (Priority: P1)

**Goal**: 发送后、模型尚未输出正文时显示「思考中」；生成期间发送按钮变为「打断」，点击即中止本轮并回到可输入态、保留已生成部分。

**Independent Test**: 发送一条消息在等待期看到「思考中」；点「打断」后输出停止、按钮恢复「发送」、输入框可用、可再次发送。

### Tests for User Story 2 ⚠️

- [X] T011 [P] [US2] Chat 组件测试：`phase` 为 `thinking|streaming` 时按钮显示「打断」且可点击、输入禁用的逻辑，新增 `frontend/src/components/Chat.test.tsx`。
- [X] T012 [P] [US2] ChatView 打断测试：打断后保留已生成部分正文、无正文时不追加助手消息、`phase` 复位为 `idle` 且可再次发送，新增 `frontend/src/views/ChatView.test.tsx`。
- [X] T013 [P] [US2] 后端 `runTurn` 中止测试：传入已 `aborted` 的 `AbortSignal` 后 `runTurn` 不发 `done`/`error`、不调用 `store.save`，新增 `backend/tests/unit/` 下用例（引用 `data-model.md` § `GenerationPhase` 与 `contracts/chat-streaming.md` § 打断语义）。

### Implementation for User Story 2

- [X] T014 [US2] `frontend/src/services/api.ts` 的 `sendMessage` 增加可选 `signal?: AbortSignal`，透传 `authFetch → fetch`；reader 循环受中止控制，中止时以可区分结果返回（区别于 `error`，避免触发用户可见错误）。
- [X] T015 [US2] 在 `frontend/src/views/ChatView.tsx` 引入生成阶段状态机：以 `GenerationPhase`（`data-model.md` § `GenerationPhase`）取代裸 `busy` 布尔；发送后置 `thinking`、首个 `onToken` 后置 `streaming`；每轮生成持一个 `AbortController` 引用。
- [X] T016 [US2] 渲染「思考中」与「打断」：`frontend/src/views/ChatView.tsx` 输出区下方在 `thinking` 时渲染「思考中」；`frontend/src/components/Chat.tsx` 按钮按 `phase !== "idle"` 显示「打断」、否则「发送」。
- [X] T017 [US2] 打断后的状态收敛：`frontend/src/views/ChatView.tsx` 打断后把已生成 `assistant`（非空才追加）落定为助手消息、清空 `streaming`、`phase` 回 `idle`；把 abort 与 `error` 路径区分（research R4/R5）。
- [X] T018 [US2] 后端断连中断接线：`backend/src/api/routes.ts` 消息 SSE 路由监听 `req` 的 `aborted` / `res` 的 `close`，调用 `session.agent.abort()` 停止本轮 Pi Agent（`Agent.abort()` 官方通道）；`writeEvent` 对已关闭连接 no-op；并将 `signal` 传入 `runTurn`（`backend/src/services/itinerary/itinerary.service.ts`，FR-011）。

**Checkpoint**: 思考中 + 打断端到端可用，US2 可独立验收。

---

## Phase 5: User Story 3 - 新增「我的行程」独立入手 (Priority: P1)

**Goal**: 从侧边栏进入「我的行程」查看自己的行程清单；点击进独立「行程详情」并返回；列表可删除且真实同步后端，聊天不再显示已删残留。

**Independent Test**: 名下有行程时列表可见；点进详情；删除后列表移除，回到聊天不显示该行程残留；无行程显示空态不报错。

### Tests for User Story 3 ⚠️

- [X] T019 [P] [US3] 行程列表测试：断言卡片展示「N 天行程 · 更新于日期」（摘要 `days` 可选——`data-model.md` § `ItinerarySummary.days`，缺失时降级不留空）、**不渲染 `destination` 明文**、空态「暂无行程」，补 `frontend/src/views/ItinerariesView.test.tsx`。
- [X] T020 [P] [US3] 行程详情测试：断言详情进/返回、删除二次确认与删除后回列表，补 `frontend/src/views/ItineraryDetailView.test.tsx`。

### Implementation for User Story 3

- [X] T021 [US3] 边栏「我的行程」入口接线到列表视图，并在 `App.tsx` 中确保 `openItinerary(id)` 进入 `itinerary-detail`、`onBack` 返回 `itineraries`（`View.id` 见 `data-model.md` § `View.id`）。
- [X] T022 [US3] 列表删除同步与聊天残留移除：确认 `frontend/src/views/ItinerariesView.tsx` 删除后刷新列表；`frontend/src/views/ChatView.tsx` 在对应会话已绑定该行程时随删除清除行程卡片（复用 `deleteItinerary`，后端 `DELETE /api/itineraries/:id` 见 `contracts/itinerary-api.md`）。
- [X] T023 [US3] 详情完整内容渲染：`frontend/src/views/ItineraryDetailView.tsx` 通过 `getItinerary(id)` 取全量（含解密后的 `destination`），复用 `ItineraryView` 渲染（research R7），并保留「返回」。

**Checkpoint**: 我的行程列表/详情/删除闭环，US3 可独立验收。

---

## Phase 6: User Story 4 - 角色控权与账户操作 (Priority: P2)

**Goal**: 侧边栏账户操作按角色显示：普通用户无「用户管理」入口且不可达；管理员可建号/改角色/重置密码；改密成功后吊销会话并回登录页。

**Independent Test**: 普通用户侧边栏底部无「用户管理」且不可达；管理员可见可走通建号/改角色/重置密码；改密成功回登录页。

### Tests for User Story 4 ⚠️

- [X] T024 [P] [US4] App 角色控权测试：普通用户不渲染「用户管理」入口、管理员渲染，补 `frontend/src/App.test.tsx`（引用 `data-model.md` § `User.role` 决定可见性）。

### Implementation for User Story 4

- [X] T025 [US4] 侧边栏底部按 `user.role` 条件渲染「用户管理」入口（仅 `admin`），普通用户无可达路径，补 `frontend/src/components/nav/Sidebar.tsx` + `frontend/src/App.tsx`（后端 `/users/*` 已有 `requireAdmin` 兜底，见 research R10）。
- [X] T026 [US4] 核对改密成功后跳转登录：`frontend/src/components/auth/ChangePassword.tsx` 作为独立视图时，改密成功 → 吊销令牌 → `useAuth` 置空 → 渲染登录页，不残留失效页面（research R9）。

**Checkpoint**: 角色控权 + 改密跳转闭环，US4 可独立验收。

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 跨故事收尾与全量验证。

- [X] T027 [P] 窄屏/表格响应式收尾：核对 `frontend/src/components/admin/UserAdmin.tsx` 表格与行程详情表格在 375px 下横向滚动或响应式布局，无内容重叠（SC-006）。
- [X] T028 [P] 全量验证：运行 `npm run frontend:build`、`npm run lint`、`npm run backend:test`、`npm run frontend:test`，并照 `quickstart.md` 手工场景 1–10 走查，记录结果证据（宪法 V）。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (P1)**: 无依赖，可立即开始。
- **Foundational (P2)**: 依赖 Setup；**阻塞所有用户故事**。
- **User Stories (P3–P6)**: 依赖 Foundational 完成；故事间可并行（人力允许）或按 P1→P2 顺序。
- **Polish (P7)**: 依赖目标故事全部完成。

### User Story Dependencies

- **US1（侧边栏，P1）**: Foundational 后即可开始，不依赖其它故事（MVP）。
- **US2（思考中/打断，P1）**: 依赖 Foundational（`GenerationPhase` 类型）；与 US1 无硬依赖，但 `ChatView` 改造与 US1 的会话状态提升共享 `ChatView.tsx`，建议排序在 US1 之后或合并同一文件改动。
- **US3（我的行程，P1）**: 依赖 US1（侧边栏「我的行程」入口）；`ChatView` 删除残留与 US2 的 `ChatView` 改动同文件。
- **US4（角色控权，P2）**: 依赖 US1（侧边栏底部插槽）。

> 说明：US1/US2/US3 均改动 `frontend/src/App.tsx` 或 `frontend/src/views/ChatView.tsx`，存在同文件耦合。若单开发者串行执行，建议顺序 US1 → US2 → US3 → US4，避免冲突。

### Within Each User Story

- 测试任务先于实现任务（TDD），确认失败后再实现。
- 类型/状态基建先于渲染/接线。
- 核心实现先于集成接线。
- 每故事止于 Checkpoint 独立验收。

### Parallel Opportunities

- 所有 `[P]` 任务可分文件并行。
- Foundational 完成后，US1 与 US2 的纯前端测试任务可并行编写。
- 同一故事内的 `[P]` 测试任务可并行。
- 不同故事的独立文件（`Sidebar.tsx` / `api.ts` / 后端 `routes.ts`）可并行。

---

## Parallel Example: User Story 2

```bash
# 测试先行，并行编写三个测试：
Task: "Chat 组件测试 … frontend/src/components/Chat.test.tsx"
Task: "ChatView 打断测试 … frontend/src/views/ChatView.test.tsx"
Task: "后端 runTurn 中止测试 … backend/tests/unit/…"

# 实现（前端 api.ts 与后端 routes/runTurn 不同文件，可并行）：
Task: "sendMessage 接受 AbortSignal … frontend/src/services/api.ts"
Task: "后端断连中断接线 … backend/src/api/routes.ts + itinerary.service.ts"
```

---

## Implementation Strategy

### MVP First（仅 US1）

1. 完成 Phase 1 Setup + Phase 2 Foundational。
2. 完成 Phase 3 US1（侧边栏 + 单视图）。
3. **停下验收**：独立测试 US1（`frontend:test` + 手工场景 1/2）。

### Incremental Delivery

1. Setup + Foundational → 基建就绪。
2. + US1 → 独立验收（MVP）。
3. + US2 → 思考中/打断可验收。
4. + US3 → 我的行程闭环。
5. + US4 → 角色控权闭环。
6. + Polish → 全量验证（`quickstart.md` 1–10）。

### Parallel Team Strategy

多开发者时：Foundational 完成后，A 负责 US1（`App.tsx`/`Sidebar.tsx`）、B 负责 US2（`ChatView.tsx`/`api.ts`/后端 `routes.ts`）、C 负责 US3（`ItinerariesView`/`ItineraryDetailView`）；US2 与 US3 的 `ChatView.tsx` 改动需在合并时协调。

---

## Notes

- `[P]` = 不同文件、无未完成依赖，可并行。
- `[Story]` 标签用于追踪到具体用户故事。
- 每个故事应可独立完成与验收。
- 宪法约束提醒：IV（列表/会话摘要不带 `destination` 明文）、V（合并前跑测试并留证据）、I（中断只用 Pi `Agent.abort()`，不 fork Agent 循环）。
- 每完成一个任务或逻辑组提交一次；任一 Checkpoint 均可停下独立验收。