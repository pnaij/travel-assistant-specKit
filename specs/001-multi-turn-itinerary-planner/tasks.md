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

- [ ] T001 Add backend dev tooling to `pyproject.toml`: `ruff`, `mypy`, `pytest`,
  `pytest-cov`, plus `ruff`/`mypy`/`pytest` config and coverage thresholds (business ≥90%,
  overall ≥80%) per constitution
- [ ] T002 [P] Scaffold React + Vite + TypeScript app in `frontend/` with ESLint and strict
  `tsconfig.json`
- [ ] T003 [P] Add `.env.example` documenting `DEEPSEEK_API_KEY`, `AMAP_KEY`, and optional
  model overrides; extend `.gitignore` to exclude `data/` and `.env`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests for Foundational (write FIRST, ensure they FAIL)

- [ ] T004 [P] Contract test for JSONL event record schema in `tests/contract/test_events.py`
  (cite `contracts/events.md`: `seq`/`ts`/`event`/`payload` shape and event types)
- [ ] T005 [P] Contract test for API error response format in
  `tests/contract/test_api_errors.py` (cite `contracts/api.md` error format + status codes)
- [ ] T006 [P] Integration test for JSONL append + replay round-trip in
  `tests/integration/test_jsonl_storage.py` (sequence monotonicity + unknown-event skip)

### Implementation for Foundational

- [ ] T007 [P] Env config module in `src/travel_assistant_speckit/config.py`: read secrets
  via env only, never log them (cite data-model.md security note + constitution)
- [ ] T008 [P] Structured JSON logging helper in `src/travel_assistant_speckit/logging.py`:
  log only `conversation_id`, event type, and timestamps — never message bodies or PII
  (FR-011)
- [ ] T009 [P] Exception hierarchy in `src/travel_assistant_speckit/exceptions.py` (explicit,
  no silent swallow per constitution)
- [ ] T010 [P] `Conversation` + `Message` pydantic models in
  `src/travel_assistant_speckit/models/conversation.py` — enforce
  `Conversation.id` (unique/immutable), `Conversation.status` (enum `active|saved`),
  `Conversation.created_at`/`Conversation.updated_at` (required),
  `Message.id` (unique), `Message.conversation_id` (required), `Message.role` (enum
  `user|assistant|system`), `Message.content` (non-empty), `Message.created_at` (required)
  per data-model.md
- [ ] T011 JSONL storage in `src/travel_assistant_speckit/storage/jsonl.py`: append-only
  write + replay reading (depends T010, T007; cite `contracts/events.md` + data-model.md
  replay rules)
- [ ] T012 [P] LLM service interface + provider config in
  `src/travel_assistant_speckit/services/llm.py` (LangChain `ChatDeepSeek` abstraction;
  fake lives in `tests/conftest.py` for DI per research.md R1)
- [ ] T013 FastAPI app skeleton + error handler + CORS in
  `src/travel_assistant_speckit/api/app.py` (cite `contracts/api.md` error format)
  (depends T009)

**Checkpoint**: Foundation ready — user story implementation can now begin

---

## Phase 3: User Story 1 - 通过多轮对话生成初始行程 (Priority: P1) 🎯 MVP

**Goal**: 用户在对话中给出目的地/日期/人数等信息，助手追问缺失项，最终生成每日活动与
交通/住宿建议的行程草案（FR-001/002/003/004/010/012）。

**Independent Test**: 从"去东京玩 5 天"开始，经追问补齐信息后得到行程草案。

### Tests for User Story 1 (write FIRST, ensure they FAIL) ⚠️

- [ ] T014 [P] [US1] Integration test for collect→clarify→generate agent flow using FakeLLM +
  fake weather/map in `tests/integration/test_itinerary_generation.py`
- [ ] T015 [P] [US1] Contract test for `POST /conversations` + `POST
  /conversations/{id}/messages` in `tests/contract/test_api_messages.py` (cite
  `contracts/api.md`)
- [ ] T016 [P] [US1] Unit test for clarification logic (FR-003 missing fields, FR-004
  contradictions) in `tests/unit/test_clarify.py`
- [ ] T017 [P] [US1] Unit test for off-topic input routing (FR-010: 闲聊/无关输入得体回应
  并引导回主线) in `tests/unit/test_off_topic.py`

### Implementation for User Story 1

- [ ] T018 [P] [US1] `Itinerary`/`DayPlan`/`Activity`/`Preference` pydantic models in
  `src/travel_assistant_speckit/models/itinerary.py` — enforce
  `Itinerary.id` (unique), `Itinerary.destination` (non-empty), `Itinerary.start_date`
  (required), `Itinerary.end_date >= start_date`, `Itinerary.travelers >= 1`,
  `Itinerary.budget >= 0`, `Itinerary.status` (enum `draft|saved`), `DayPlan.date` (in
  itinerary date range), `Activity.name` (non-empty), `Activity.type` (enum),
  `Activity.end_time >= start_time`, `Preference.pace` (enum), `Preference.budget >= 0`
  per data-model.md
- [ ] T019 [P] [US1] Weather service (wttr.in) serving FR-012 in
  `src/travel_assistant_speckit/services/weather.py`: `httpx` client, 5s timeout, graceful
  degrade (cite research.md R3)
- [ ] T020 [P] [US1] Map service (Amap) serving FR-012 in
  `src/travel_assistant_speckit/services/map.py`: geocode/POI/distance via `AMAP_KEY`,
  timeout + degrade (cite research.md R4)
- [ ] T021 [US1] LangGraph state machine (`collect_info → clarify → generate`) in
  `src/travel_assistant_speckit/agents/graph.py` (depends T010, T018, T012, T019, T020)
- [ ] T022 [US1] Off-topic guard (FR-010) in the graph routing in
  `src/travel_assistant_speckit/agents/graph.py` (depends T021)
- [ ] T023 [US1] API routes for create conversation + send message in
  `src/travel_assistant_speckit/api/routes.py` (depends T013, T021, T011)
- [ ] T024 [US1] Frontend chat UI + API client + main conversation page in
  `frontend/src/components/ChatThread.tsx`, `frontend/src/services/api.ts`,
  `frontend/src/pages/ConversationPage.tsx`
- [ ] T025 [US1] Frontend tests for chat flow with mocked API client in `frontend/tests/`

**Checkpoint**: US1 (MVP) fully functional and independently testable

---

## Phase 4: User Story 2 - 在对话中迭代修改行程 (Priority: P2)

**Goal**: 用户对已有行程提出增删景点/调整天数/更换住宿/调整节奏，助手更新行程并说明
改动差异（FR-005, FR-009 约束冲突提示）。

**Independent Test**: 在已有行程草案上发送"第二天太赶了，减少一个景点"，得到更新后的
行程与改动说明。

### Tests for User Story 2 (write FIRST, ensure they FAIL) ⚠️

- [ ] T026 [P] [US2] Integration test for itinerary revision (add/remove/change days) with
  FakeLLM in `tests/integration/test_itinerary_revision.py`
- [ ] T027 [P] [US2] Unit test for revision diff reporting + budget/day conflict handling
  (FR-009) in `tests/unit/test_revision.py`

### Implementation for User Story 2

- [ ] T028 [US2] Revise node in LangGraph (modify itinerary + produce diff summary) in
  `src/travel_assistant_speckit/agents/revise.py` (depends T021)
- [ ] T029 [US2] Frontend itinerary rendering + change/diff highlight in
  `frontend/src/components/ItineraryView.tsx` (depends T024)

**Checkpoint**: US1 + US2 both work independently

---

## Phase 5: User Story 3 - 保存、查看与导出最终行程 (Priority: P3)

**Goal**: 用户确认并保存最终行程，可查看历史行程并导出为可复制文本（FR-006/007/008）。

**Independent Test**: 保存行程后，重启后端仍可查看，并可导出文本。

### Tests for User Story 3 (write FIRST, ensure they FAIL) ⚠️

- [ ] T030 [P] [US3] Contract test for save/view/export endpoints in
  `tests/contract/test_api_itinerary.py` (cite `contracts/api.md`)
- [ ] T031 [P] [US3] Integration test for save → replay → view round-trip in
  `tests/integration/test_save_view.py`

### Implementation for User Story 3

- [ ] T032 [US3] Save node + `itinerary.saved` event emission in
  `src/travel_assistant_speckit/agents/save.py` (depends T021, T011)
- [ ] T033 [US3] API routes for GET itinerary / POST save / GET conversation / GET export in
  `src/travel_assistant_speckit/api/routes.py` (depends T023)
- [ ] T034 [US3] Itinerary text/Markdown export formatter in
  `src/travel_assistant_speckit/services/export.py` (depends T018)
- [ ] T035 [US3] Frontend save/export buttons + history view in
  `frontend/src/components/ItineraryActions.tsx` (depends T029)

**Checkpoint**: All user stories independently functional

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Cross-cutting quality, compliance, and validation

- [ ] T036 [P] Add docstrings to all public modules/functions (constitution principle 5);
  update `README.md` with setup + run instructions
- [ ] T037 Run `quickstart.md` end-to-end validation and quality gates: `ruff check` +
  `mypy src` + `pytest --cov` (backend), `npm run lint` + `tsc --noEmit` + `npm test`
  (frontend); confirm coverage thresholds
- [ ] T038 [P] Contract test sweep: ensure every endpoint in `contracts/api.md` and event type
  in `contracts/events.md` is covered by a contract test

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS all user stories
- **User Stories (Phase 3+)**: Depend on Foundational; proceed sequentially P1 → P2 → P3 (or
  in parallel if staffed)
- **Polish (Phase 6)**: Depends on all desired stories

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
5. Each story adds value without breaking previous stories

---

## Notes

- [P] = different files, no dependencies; [Story] maps to spec.md user stories
- Each story is independently completable and testable
- Verify tests FAIL before implementing (TDD per constitution)
- Commit after each task or logical group; stop at checkpoints to validate
- Coverage gates enforced at T037; external services (weather/map/LLM) always mocked/faked