---

description: "Task list for feature implementation"
---

# Tasks: 多轮对话行程规划助手

**Input**: Design documents from `/specs/001-multi-turn-itinerary-planner/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md,
data-model.md, contracts/

**Tests**: REQUIRED — the project constitution mandates Test-First (TDD) with coverage gates
(业务逻辑 ≥90% / 整体 ≥80%), so every phase includes test tasks written BEFORE implementation.

**Organization**: Tasks are grouped by user story to enable independent implementation and
testing of each story.

## Format: `- [ ] [ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Backend (Python): `src/travel_assistant_speckit/`, tests at `tests/` repository root
- Frontend (React/TS): `frontend/src/`, tests at `frontend/tests/`
- Runtime data: `data/` (gitignored)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization, tooling, and scaffolding

- [X] T001 Add backend dev tooling to `pyproject.toml`: `ruff`, `mypy`, `pytest`,
  `pytest-cov`, plus `ruff`/`mypy`/`pytest` config and coverage thresholds (business ≥90%,
  overall ≥80%) per constitution
- [X] T002 [P] Scaffold React + Vite + TypeScript app in `frontend/` with ESLint and strict
  `tsconfig.json`
- [X] T003 [P] Add `.env.example` documenting `DEEPSEEK_API_KEY`, `AMAP_KEY`, and optional
  model overrides; extend `.gitignore` to exclude `data/` and `.env`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests for Foundational (write FIRST, ensure they FAIL)

- [X] T004 [P] Contract test for JSONL event record schema in `tests/contract/test_events.py`
  (cite `contracts/events.md`: `seq`/`ts`/`event`/`payload` shape and event types)
- [X] T005 [P] Contract test for API error response format in
  `tests/contract/test_api_errors.py` (cite `contracts/api.md` error format + status codes)
- [X] T006 [P] Integration test for JSONL append + replay round-trip in
  `tests/integration/test_jsonl_storage.py` (sequence monotonicity + unknown-event skip)

### Implementation for Foundational

- [X] T007 [P] Env config module in `src/travel_assistant_speckit/config.py`: read secrets
  via env only, never log them (cite data-model.md security note + constitution)
- [X] T008 [P] Structured JSON logging helper in `src/travel_assistant_speckit/logging.py`:
  log only `conversation_id`, event type, and timestamps — never message bodies or PII
  (FR-011)
- [X] T009 [P] Exception hierarchy in `src/travel_assistant_speckit/exceptions.py` (explicit,
  no silent swallow per constitution)
- [X] T010 [P] `Conversation` + `Message` pydantic models in
  `src/travel_assistant_speckit/models/conversation.py` — enforce
  `Conversation.id` (unique/immutable), `Conversation.status` (enum `active|saved`),
  `Conversation.created_at`/`Conversation.updated_at` (required),
  `Message.id` (unique), `Message.conversation_id` (required), `Message.role` (enum
  `user|assistant|system`), `Message.content` (non-empty), `Message.created_at` (required)
  per data-model.md
- [X] T011 JSONL storage in `src/travel_assistant_speckit/storage/jsonl.py`: append-only
  write + replay reading (depends T010, T007; cite `contracts/events.md` + data-model.md
  replay rules)
- [X] T012 [P] LLM service interface + provider config in
  `src/travel_assistant_speckit/services/llm.py` (LangChain `ChatDeepSeek` abstraction;
  fake lives in `tests/conftest.py` for DI per research.md R1)
- [X] T013 FastAPI app skeleton + error handler + CORS in
  `src/travel_assistant_speckit/api/app.py` (cite `contracts/api.md` error format)
  (depends T009)

**Checkpoint**: Foundation ready — user story implementation can now begin

---

## Phase 3: User Story 1 - 通过多轮对话生成初始行程 (Priority: P1) 🎯 MVP

**Goal**: 用户在对话中给出目的地/日期/人数等信息，助手追问缺失项，最终生成每日活动与
交通/住宿建议的行程草案（FR-001/002/003/004/010/012）。

**Independent Test**: 从"去东京玩 5 天"开始，经追问补齐信息后得到行程草案。

### Tests for User Story 1 (write FIRST, ensure they FAIL) ⚠️

- [X] T014 [P] [US1] Integration test for collect→clarify→generate agent flow using FakeLLM +
  fake weather/map in `tests/integration/test_itinerary_generation.py`
- [X] T015 [P] [US1] Contract test for `POST /conversations` + `POST
  /conversations/{id}/messages` in `tests/contract/test_api_messages.py` (cite
  `contracts/api.md`)
- [X] T016 [P] [US1] Unit test for clarification logic (FR-003 missing fields, FR-004
  contradictions) in `tests/unit/test_clarify.py`
- [X] T017 [P] [US1] Unit test for off-topic input routing (FR-010: 闲聊/无关输入得体回应
  并引导回主线) in `tests/unit/test_off_topic.py`

### Implementation for User Story 1

- [X] T018 [P] [US1] `Itinerary`/`DayPlan`/`Activity`/`Preference` pydantic models in
  `src/travel_assistant_speckit/models/itinerary.py` — enforce
  `Itinerary.id` (unique), `Itinerary.destination` (non-empty), `Itinerary.start_date`
  (required), `Itinerary.end_date >= start_date`, `Itinerary.travelers >= 1`,
  `Itinerary.budget >= 0`, `Itinerary.status` (enum `draft|saved`), `DayPlan.date` (in
  itinerary date range), `Activity.name` (non-empty), `Activity.type` (enum),
  `Activity.end_time >= start_time`, `Preference.pace` (enum), `Preference.budget >= 0`
  per data-model.md
- [X] T019 [P] [US1] Weather service (和风天气 QWeather) serving FR-012 in
  `src/travel_assistant_speckit/services/weather.py`: `httpx` client, 5s timeout, graceful
  degrade (cite research.md R3)
- [X] T020 [P] [US1] Map service (Amap) serving FR-012 in
  `src/travel_assistant_speckit/services/map.py`: geocode/POI/distance via `AMAP_KEY`,
  timeout + degrade (cite research.md R4)
- [X] T021 [US1] LangGraph state machine (`collect_info → clarify → generate`) in
  `src/travel_assistant_speckit/agents/graph.py` (depends T010, T018, T012, T019, T020)
- [X] T022 [US1] Off-topic guard (FR-010) in the graph routing in
  `src/travel_assistant_speckit/agents/graph.py` (depends T021)
- [X] T023 [US1] API routes for create conversation + send message in
  `src/travel_assistant_speckit/api/routes.py` (depends T013, T021, T011)
- [X] T024 [US1] Frontend chat UI + API client + main conversation page in
  `frontend/src/components/ChatThread.tsx`, `frontend/src/services/api.ts`,
  `frontend/src/pages/ConversationPage.tsx`
- [X] T025 [US1] Frontend tests for chat flow with mocked API client in `frontend/tests/`

**Checkpoint**: US1 (MVP) fully functional and independently testable

---

## Phase 4: User Story 2 - 在对话中迭代修改行程 (Priority: P2)

**Goal**: 用户对已有行程提出增删景点/调整天数/更换住宿/调整节奏，助手更新行程并说明
改动差异（FR-005, FR-009 约束冲突提示）。

**Independent Test**: 在已有行程草案上发送"第二天太赶了，减少一个景点"，得到更新后的
行程与改动说明。

### Tests for User Story 2 (write FIRST, ensure they FAIL) ⚠️

- [X] T026 [P] [US2] Integration test for itinerary revision (add/remove/change days) with
  FakeLLM in `tests/integration/test_itinerary_revision.py`
- [X] T027 [P] [US2] Unit test for revision diff reporting + budget/day conflict handling
  (FR-009) in `tests/unit/test_revision.py`

### Implementation for User Story 2

- [X] T028 [US2] Revise node in LangGraph (modify itinerary + produce diff summary) in
  `src/travel_assistant_speckit/agents/revise.py` (depends T021)
- [X] T029 [US2] Frontend itinerary rendering + change/diff highlight in
  `frontend/src/components/ItineraryView.tsx` (depends T024)

**Checkpoint**: US1 + US2 both work independently

---

## Phase 5: User Story 3 - 保存、查看与导出最终行程 (Priority: P3)

**Goal**: 用户确认并保存最终行程，可查看历史行程并导出为可复制文本（FR-006/007/008）。

**Independent Test**: 保存行程后，重启后端仍可查看，并可导出文本。

### Tests for User Story 3 (write FIRST, ensure they FAIL) ⚠️

- [X] T030 [P] [US3] Contract test for save/view/export endpoints in
  `tests/contract/test_api_itinerary.py` (cite `contracts/api.md`)
- [X] T031 [P] [US3] Integration test for save → replay → view round-trip in
  `tests/integration/test_save_view.py`

### Implementation for User Story 3

- [X] T032 [US3] Save node + `itinerary.saved` event emission in
  `src/travel_assistant_speckit/agents/save.py` (depends T021, T011)
- [X] T033 [US3] API routes for GET itinerary / POST save / GET conversation / GET export in
  `src/travel_assistant_speckit/api/routes.py` (depends T023)
- [X] T034 [US3] Itinerary text/Markdown export formatter in
  `src/travel_assistant_speckit/services/export.py` (depends T018)
- [X] T035 [US3] Frontend save/export buttons + history view in
  `frontend/src/components/ItineraryActions.tsx` (depends T029)

**Checkpoint**: All user stories independently functional

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Cross-cutting quality, compliance, and validation

- [X] T036 [P] Add docstrings to all public modules/functions (constitution principle 5);
  update `README.md` with setup + run instructions
- [X] T037 Run `quickstart.md` end-to-end validation and quality gates: `ruff check` +
  `mypy src` + `pytest --cov` (backend), `npm run lint` + `tsc --noEmit` + `npm test`
  (frontend); confirm coverage thresholds
- [X] T038 [P] Contract test sweep: ensure every endpoint in `contracts/api.md` and event type
  in `contracts/events.md` is covered by a contract test

---

## Phase 7: 前端优化（Frontend Optimization）

**Goal**: 将前端从「可运行」提升为「可用、可读、移动优先」，落地 plan.md 前端优化计划
的问题项 P-1~P-6；不新增运行时依赖（CSS Modules + 内联 SVG，见 research.md R9~R13）。

**Independent Test**: 依次通过 plan.md 前端优化计划「验收标准」的 6 项，以及
quickstart.md「前端验证场景」的 5 项。

### Tests for Frontend Optimization (write FIRST, ensure they FAIL) ⚠️

> 前端测试经 Vitest + React Testing Library 运行，API 用 mock；先写测试，确认其因组件缺
> 失或旧实现而失败。

- [X] T039 [P] Tests for `MessageBubble` in `frontend/tests/MessageBubble.test.tsx`：用户右
  /助手左/系统居中的角色样式、`white-space: pre-line` 保留换行、不渲染 HTML/Markdown
  （cite `contracts/ui.md` MessageBubble）
- [X] T040 [P] Tests for `ChatThread` in `frontend/tests/ChatThread.test.tsx`（替换旧测试）：
  空列表显示空状态、新消息后自动滚动到底部、`isLoading` 时显示「思考中」占位（cite
  `contracts/ui.md` ChatThread）
- [X] T041 [P] Tests for `ItineraryView`/`DayPlanCard`/`ActivityItem` in
  `frontend/tests/ItineraryView.test.tsx`：`itinerary` 为 null 不渲染、活动按类型显示图
  标、按 `start_time` 排序、住宿与备注可见（cite `contracts/ui.md` ItineraryView）
- [X] T042 [P] Tests for `Composer` in `frontend/tests/Composer.test.tsx`：回车发送、
  Shift+Enter 换行、空内容不发送、`disabled` 时不可发送（cite `contracts/ui.md` Composer）
- [X] T043 [P] Tests for `ConversationPage` in `frontend/tests/ConversationPage.test.tsx`：
  加载态禁用输入、错误态显示可读提示（ApiError）、空状态、保存/导出走 toast 反馈（cite
  `data-model.md` 前端 UI 状态 `isLoading`/`error`/`toasts`）

### Design Foundation

- [X] T044 Create design tokens in `frontend/src/styles/tokens.css`：定义 `--color-*`、
  `--space-1..6`、`--text-xs..xl`、`--radius-sm/md/lg`、`--shadow-sm/md`、`--max-width`
  （cite `contracts/ui.md` 设计 token 表，正文对比度不得低于 4.5:1）

**Checkpoint**: design token 就绪，组件可开始实现

### Primitive Components（不同文件，可并行）

- [X] T045 [P] Implement `MessageBubble` in `frontend/src/components/MessageBubble.tsx`
  （depends T039, T044；cite `contracts/ui.md` MessageBubble）
- [X] T046 [P] Implement `Toast` + `ToastItem` type in `frontend/src/components/Toast.tsx`
  （depends T044；cite `contracts/ui.md` Toast、`data-model.md` 前端 UI 状态 `toasts`）
- [X] T047 [P] Implement `EmptyState` in `frontend/src/components/EmptyState.tsx`：区分「尚
  未开始对话」与「已对话但无行程」（depends T044；cite `contracts/ui.md` 状态与错误处理）
- [X] T048 [P] Implement `ActivityItem` in `frontend/src/components/ActivityItem.tsx`：内联
  SVG 类型图标（景点/餐饮/交通/住宿）、时间、备注（depends T044；cite `contracts/ui.md`
  ActivityItem）
- [X] T049 [P] Implement `DayPlanCard` in `frontend/src/components/DayPlanCard.tsx`：单日时
  间线 + 住宿（depends T048；cite `contracts/ui.md` DayPlanCard）
- [X] T050 [P] Implement `Composer` in `frontend/src/components/Composer.tsx`：输入框 + 发
  送按钮 + 回车/Shift+Enter + 禁用态（depends T042, T044；cite `contracts/ui.md` Composer）

### Composite Components（依赖基础组件）

- [X] T051 Refactor `ChatThread` in `frontend/src/components/ChatThread.tsx`：改用
  `MessageBubble` + `EmptyState`，加自动滚动与「思考中」占位（depends T045, T047, T040）
- [X] T052 Refactor `ItineraryView` in `frontend/src/components/ItineraryView.tsx`：行程头
  （目的地/起止日期/天数/人数）+ `DayPlanCard` 列表（depends T049, T041）
- [X] T053 Refactor `ItineraryActions` in `frontend/src/components/ItineraryActions.tsx`：
  保存/导出按钮 + 无行程禁用 + 复制/下载 + toast 反馈（depends T046）

### API Layer

- [X] T054 Add `ApiError`（含 `code` + 可读 `message` 映射）in
  `frontend/src/services/api.ts`：过滤非 2xx 并抛出映射后的 `ApiError`；导出接口返回文本
  并新增下载辅助函数（cite `contracts/api.md` 错误响应格式、`contracts/ui.md` 状态与错误
  处理）

### State Orchestration

- [X] T055 Refactor `ConversationPage` in `frontend/src/pages/ConversationPage.tsx`：接入
  `isLoading`/`error`/`toasts` 状态、`ApiError` 捕获、自动滚动、导出复制+下载（depends
  T050, T051, T052, T053, T054, T043；cite `data-model.md` 前端 UI 状态）

### Responsive Layout

- [X] T056 Responsive layout in `frontend/src/index.css` + `App.tsx`：移动优先单列 + 桌面
  ≥768px 两栏（左对话右行程）、吸底输入框（depends T051, T052；cite `research.md` R10）

### Polish & Validation

- [X] T057 Run frontend quality gates + validation：`cd frontend && npm run lint`、
  `npx tsc --noEmit`、`npm test`；对照 plan.md 前端优化计划「验收标准」6 项与 quickstart.md
  「前端验证场景」5 项逐条确认
- [X] T058 [P] Update `README.md` frontend section（设计 token、组件、响应式断点），若现无
  前端章节则补一节

---

## Phase 8: 后端 Agent 重构（model-centered）

**Goal**: 让后端真正体现 agent 能力——模型是唯一决策者与用户可见文本的唯一来源，代码只做
持久化、schema 校验、外部工具与确定性护栏；消除 `clarify`/`off_topic`/`save`/行程摘要的
硬编码话术，并接线 `DEEPSEEK_BASE_URL`。落地 plan.md 后端 Agent 重构计划问题项 A-1~A-7。

**Independent Test**: 依次通过 plan.md 后端 Agent 重构计划「验收标准」6 项与 quickstart.md
「后端 agent 行为验证」6 条。

### Tests for Backend Agent (write FIRST, ensure they FAIL) ⚠️

- [X] T059 [P] Contract test for `decide` output schema in
  `tests/contract/test_agent_decision.py`：`action` 枚举五值、`reply` 非空、`slots` 仅白名
  单键（cite `contracts/agent.md` 决策输出）
- [X] T060 [P] Unit test for `validate` guardrail in `tests/unit/test_guardrails.py`：FR-003 缺
  关键项→强制 ask、FR-004 矛盾→强制 ask 并指明字段、FR-009 越界→强制 ask、未违反时完整
  放行（cite `contracts/agent.md` 确定性护栏）
- [X] T061 [P] Unit test that `reply` comes from the model in `tests/unit/test_agent_reply.py`：
  FakeLLM 返回自定义文案时 agent 原样返回、无硬编码模板覆盖（cite `contracts/agent.md`）

### Foundation

- [X] T062 [P] Wire `deepseek_base_url` into `DeepSeekChatModel`/`build_llm` in
  `src/travel_assistant_speckit/services/llm.py` and pass from
  `src/travel_assistant_speckit/api/app.py`（cite `research.md` R18）

### Implementation

- [X] T063 [P] Define `Decision` + `Slots` pydantic models in
  `src/travel_assistant_speckit/agents/decision.py`：`action` Literal 枚举、`reply` 必填非空、
  `slots` 白名单字段（cite `contracts/agent.md` 决策输出、`data-model.md` Agent 工作状态
  `action`/`reply`/`slots`）
- [X] T064 [P] Implement `decide` node in `src/travel_assistant_speckit/agents/decide.py`：单次
  LLM 调用输出 `{action, reply, slots}` 并解析为 `Decision`（depends T063；cite
  `contracts/agent.md`）
- [X] T065 [P] Implement `validate` guardrail in `src/travel_assistant_speckit/agents/validate.py`：
  合并 `slots` 到 facts、执行 FR-003/004/009 否决、返回强制 ask + 确定性纠正文案（depends
  T063；cite `contracts/agent.md` 确定性护栏）
- [X] T066 [P] Expose weather/map tools（`get_weather`/`get_coordinates`/`get_distance`）in
  `src/travel_assistant_speckit/agents/tools.py`：失败返回 null 不抛错（cite
  `contracts/agent.md` 工具）
- [X] T067 Refactor `src/travel_assistant_speckit/agents/graph.py` 到
  `START→decide→validate→dispatch(generate/revise/save/END)`；删除 `_extract`/`_route`/
  `_clarify`/`_off_topic`（depends T064, T065）
- [X] T068 Refactor `generate` node：模型写 `reply`（行程摘要），天气/地图经工具注入为事实；
  删除 `summarize_itinerary` 模板（depends T067, T066；cite `research.md` R19）
- [X] T069 Refactor `save` node in `src/travel_assistant_speckit/agents/save.py`：确认话术来自
  decide 的 `reply`，节点只做持久化 + 状态置 `saved`（depends T067；cite
  `contracts/agent.md` 保存）

**Checkpoint**: 后端 agent 全链路走通，无硬编码话术，护栏兜底 FR-003/004/009

### Polish & Validation

- [X] T070 Run backend quality gates + validation：`uv run ruff check .`、`uv run mypy src`、
  `uv run pytest --cov --cov-fail-under=80`；对照 quickstart.md「后端 agent 行为验证」6 条逐
  条确认
- [X] T071 [P] Update `README.md` + agent 模块 docstrings 描述新架构（decide/validate/
  generate/revise/save）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS all user stories
- **User Stories (Phase 3+)**: Depend on Foundational; proceed sequentially P1 → P2 → P3 (or
  in parallel if staffed)
- **Polish (Phase 6)**: Depends on all desired stories
- **Frontend optimization (Phase 7)**: Depends on Phase 6; cross-cutting UI work, no new user story
- **后端 Agent 重构 (Phase 8)**: Depends on Phase 7; cross-cutting backend work, no new user story

### User Story Dependencies

- **US1 (P1)**: after Foundational; no story dependencies
- **US2 (P2)**: after Foundational; extends US1's agent but independently testable
- **US3 (P3)**: after Foundational; extends US1's storage/agent but independently testable

### Within Each User Story

- Tests MUST be written and FAIL before implementation
- Models before services; services before agent/endpoints; backend before frontend
- Story complete (checkpoint) before moving to next priority

### Parallel Opportunities

- Setup T002/T003, Foundational T004–T010 are [P] (different files)
- US1 tests T014–T017 and models/services T018–T020 are [P]
- Once Foundational completes, US1/US2/US3 could be staffed in parallel

---

## Parallel Example: User Story 1

```bash
# Launch all tests for US1 together (write first, fail):
Task: "Integration test ... test_itinerary_generation.py"
Task: "Contract test ... test_api_messages.py"
Task: "Unit test ... test_clarify.py"
Task: "Unit test ... test_off_topic.py"

# Launch all models/services for US1 together:
Task: "Itinerary/... models in src/.../models/itinerary.py"
Task: "Weather service in src/.../services/weather.py"
Task: "Map service in src/.../services/map.py"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL — blocks all stories)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: test US1 independently per its Independent Test
5. Demo/deploy if ready

### Incremental Delivery

1. Setup + Foundational → foundation ready
2. US1 → 生成初始行程 → validate → MVP 🎯
3. US2 → 迭代修改 → validate
4. US3 → 保存/查看/导出 → validate
5. Frontend optimization (Phase 7) → 视觉/交互/响应式 → validate
6. Each story adds value without breaking previous stories

---

## Notes

- [P] = different files, no dependencies; [Story] maps to spec.md user stories
- Each story is independently completable and testable
- Verify tests FAIL before implementing (TDD per constitution)
- Commit after each task or logical group; stop at checkpoints to validate
- Coverage gates enforced at T037; external services (weather/map/LLM) always mocked/faked