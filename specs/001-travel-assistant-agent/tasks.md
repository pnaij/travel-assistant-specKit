# Tasks: 旅行助手 Agent

**Input**: Design documents from `specs/001-travel-assistant-agent/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: 宪法原则 V 要求对外部 IO 韧性、隐私加密等关键路径写自动化测试；本清单在 Foundational 阶段内置 crypto/http/storage 单元测试，并在每个用户故事含一条集成测试。

**Organization**: 任务按用户故事分组，每个故事可独立实现、独立测试、独立交付。

## Format: `[ID] [P?] [Story] Description`

> 说明：测试任务在文档中列于实现任务之前以体现「测试先写」（宪法 V），
> 其 Task ID 仍按整体执行顺序编号（如 US1 的集成测试为 T024）。

- **[P]**: 可并行（不同文件、无未完成依赖）
- **[Story]**: 所属用户故事（US1/US2）

## Path Conventions

Web 应用结构：`backend/src/`、`frontend/src/`、`backend/tests/`。

---

## Phase 1: Setup（共享基础设施）

**Purpose**: 项目初始化与基础结构

- [ ] T001 初始化后端 TypeScript 项目（package.json、严格 tsconfig、Node >=22.19、依赖 Express + pi SDK + vitest）在 `backend/`
- [ ] T002 [P] 初始化前端 React + Vite 项目在 `frontend/`
- [ ] T003 [P] 实现环境配置加载并创建 `backend/.env.example`（`DEEPSEEK_API_KEY`、`AMAP_KEY`、`QWEATHER_KEY`、`TRAVEL_ENCRYPTION_KEY`），缺失加密密钥即报错，在 `backend/src/config/env.ts`
- [ ] T004 [P] 配置后端 Vitest 测试运行器在 `backend/vitest.config.ts`
- [ ] T005 [P] 配置 Biome（lint/format）与根级 npm scripts 在 `biome.json`、根 `package.json`

---

## Phase 2: Foundational（阻塞性前置）

**Purpose**: 任何用户故事开始前必须完成的核心基础设施

**⚠️ CRITICAL**: 此阶段完成前，禁止开始任何用户故事。

- [ ] T006 [P] 实现带超时 + 指数退避重试（含抖动、错误分类：超时/5xx/429 可重试、4xx 不可重试）的 HttpClient，并附带单元测试，在 `backend/src/services/http/client.ts` 与 `backend/tests/unit/http.test.ts`
- [ ] T007 [P] 实现 AES-256-GCM 加解密（密钥来自 `TRAVEL_ENCRYPTION_KEY`，缺失即抛错、不降级），附往返与缺密钥单元测试，在 `backend/src/services/crypto/cipher.ts` 与 `backend/tests/unit/crypto.test.ts`
- [ ] T008 定义领域类型（约束见 data-model.md：`TripRequest.days`、`TripRequest.budget.scope`、`Itinerary.status`、`ItineraryItem.type/day/status`、`Feedback.change`）在 `backend/src/domain/types.ts`
- [ ] T009 实现加密文件存储与最小非敏感索引（每份行程 `<id>.enc`；索引仅 id/status/createdAt/updatedAt），附测试（依赖 T007、T008），在 `backend/src/storage/` 与 `backend/tests/unit/storage.test.ts`
- [ ] T010 装配 Pi Agent：`createModels()` + `deepseekProvider()` + `new Agent({ initialState: { systemPrompt, model, tools: [] }, streamFn: models.streamSimple.bind(models) })`（依赖 T003；参考 `pi-agent-core` quick start），在 `backend/src/agent/agent.ts`
- [ ] T011 实现统一错误处理与隐私安全日志（不得输出明文隐私字段），在 `backend/src/api/errors.ts` 与 `backend/src/services/logging.ts`

**Checkpoint**: 基础设施就绪，用户故事可开始。

---

## Phase 3: User Story 1 - 文字需求生成完整行程 (Priority: P1) 🎯 MVP

**Goal**: 用户文字给出目的地/天数/预算，系统生成覆盖景点/酒店/交通/餐饮四类的行程并可持久化。

**Independent Test**: 输入「去北京玩 3 天，预算 3000 元」→ 流式返回四类行程，天数=3，当地总费用在预算 ±10% 内或显式说明；前程可保存并通过 GET 读取。

### Tests for User Story 1

- [ ] T024 [US1] 集成测试：文字提示 → 完整行程（`faux` provider + mock 高德/和风），在 `backend/tests/integration/generate.test.ts`

### Implementation for User Story 1

- [ ] T012 [P] [US1] 高德适配器：POI 搜索（景点/酒店/餐饮）、地理编码、路线规划，附 mock 单测（依赖 T006），在 `backend/src/services/amap/amap.ts` 与 `backend/tests/unit/amap.test.ts`
- [ ] T013 [P] [US1] 和风天气适配器：城市定位 + 逐日预报，附 mock 单测（依赖 T006），在 `backend/src/services/qweather/qweather.ts` 与 `backend/tests/unit/qweather.test.ts`
- [ ] T014 [P] [US1] 定义工具 `search_attractions`/`search_hotels`/`search_restaurants`（`pi-schema` 参数 `obj`/`str` + 校验 + 重试后错误返回，见 contracts/tools.md），在 `backend/src/agent/tools/attractions.tool.ts`、`hotels.tool.ts`、`restaurants.tool.ts`
- [ ] T015 [P] [US1] 定义工具 `search_transit`/`get_weather`（`pi-schema` 参数 + 校验），在 `backend/src/agent/tools/transit.tool.ts`、`weather.tool.ts`
- [ ] T016 [US1] 组装 `AgentTool[]` 并赋值 `agent.state.tools` 注册全部工具（依赖 T014、T015），在 `backend/src/agent/agent.ts`
- [ ] T017 [US1] 编写系统提示词（约束：四类齐全、天数一致、预算口径=当地花销、跨城大交通单列、隐私措辞；关键信息缺失或目的地歧义时先提问澄清再生成，见 FR-007），在 `backend/src/agent/system-prompt.ts`
- [ ] T018 [US1] 实现行程服务：编排生成、构建 `Itinerary`、加密落盘、读取、列出（依赖 T009、T016；约束见 data-model.md `Itinerary`/`ItineraryItem`），在 `backend/src/services/itinerary/itinerary.service.ts`
- [ ] T019 [US1] 实现 Express 路由 `POST /conversations`、`POST /conversations/:id/messages`（SSE 事件 `token`/`itinerary`/`done`/`error`，见 contracts/api.md），在 `backend/src/api/routes.ts`
- [ ] T020 [US1] 实现 Express 路由 `GET /itineraries`、`GET /itineraries/:id`，在 `backend/src/api/routes.ts`
- [ ] T021 [US1] 装配入口（Express + `pi-agent-core` Agent 绑定 + SSE 代理 token 流），在 `backend/src/index.ts`
- [ ] T022 [P] [US1] 前端 SSE 客户端 + 聊天输入界面，在 `frontend/src/services/api.ts`、`frontend/src/components/Chat.tsx`
- [ ] T023 [P] [US1] 前端行程渲染组件（按天分段/表格，四类图标），在 `frontend/src/components/ItineraryView.tsx`

**Checkpoint**: User Story 1 可独立跑通并验证。

---

## Phase 4: User Story 2 - 根据反馈实时调整行程 (Priority: P2)

**Goal**: 用户对行程项提出更换/删除/增加/时间调整，系统即时返回更新后的行程，并支持跨会话继续调整。

**Independent Test**: 在已生成行程上提出「把第二天的酒店换成更便宜、离地铁近的」→ 30s 内返回更新行程；重启后端后可从历史行程载入继续。

### Tests for User Story 2

- [ ] T028 [US2] 集成测试：反馈 → 更新后的行程（`faux` provider + mock 适配器），在 `backend/tests/integration/adjust.test.ts`

### Implementation for User Story 2

- [ ] T025 [US2] 实现反馈应用：`Feedback.change`（replace/remove/add/reschedule）落到 `ItineraryItem` 并持久化更新（约束见 data-model.md `Feedback.change`、`ItineraryItem.status`）；对互相矛盾或歧义的反馈先向用户澄清（FR-007），在 `backend/src/services/itinerary/itinerary.service.ts`
- [ ] T026 [US2] 实现跨会话续用：新会话解密载入历史 `Itinerary` 作为上下文继续调整，在 `backend/src/agent/context.ts`
- [ ] T027 [US2] 前端反馈输入 + 更新行程重新渲染，在 `frontend/src/components/FeedbackInput.tsx` 与 `frontend/src/components/ItineraryView.tsx`

**Checkpoint**: User Story 1 与 2 均可独立工作。

---

## Phase 5: Polish & Cross-Cutting Concerns

**Purpose**: 影响多个故事的收尾与隐私生命周期

- [ ] T029 [P] 导出端点 `GET /itineraries/:id/export`（用户可控导出），在 `backend/src/api/routes.ts`
- [ ] T030 [P] 删除端点 `DELETE /itineraries/:id`（不可恢复），在 `backend/src/api/routes.ts`
- [ ] T031 [P] 容器化与上云准备（`backend/Dockerfile`、环境变量说明文档），在 `backend/Dockerfile`、`docs/deploy.md`
- [ ] T032 运行 `quickstart.md` 端到端验证，逐项确认 5 个场景通过：①四类行程生成 ②反馈更新 ③重启后载入续用 ④断网/非法 key 返回可理解失败 ⑤数据目录为密文，在 `quickstart.md`
- [ ] T033 隐私加固审计：确认 `~/.travel-assistant/data/` 内 `<id>.enc` 全为密文；索引仅含 id/status/createdAt/updatedAt（无 destination/location）；后端日志与异常无明文行程字段，在 `backend/src` 与数据目录

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖，可立即开始
- **Foundational (Phase 2)**: 依赖 Setup，**阻塞所有用户故事**
- **User Stories (Phase 3+)**: 依赖 Foundational 完成
- **Polish (Phase 5)**: 依赖目标用户故事完成

### User Story Dependencies

- **US1 (P1)**: Foundational 完成后即可开始，不依赖其它故事
- **US2 (P2)**: 依赖 US1（使用已生成行程），但自身可独立验证

### Within Each User Story

- 测试先写、先失败，再实现（宪法 V）
- Foundational 依赖链：T007 → T009 → T008 已定义；T006 独立；适配器依赖 T006

### Parallel Opportunities

- Setup 的 T002/T003/T004/T005 可并行
- Foundational 的 T006/T007/T008 可并行（T009 依赖 T007/T008）
- US1 内：T012/T013/T014/T015 可并行；T022/T023 可并行
- Polish 的 T029/T030/T031 可并行

---

## Implementation Strategy

### MVP First（仅 US1）

1. 完成 Phase 1 Setup
2. 完成 Phase 2 Foundational（关键，阻塞所有故事）
3. 完成 Phase 3 US1
4. **停下验证**：独立测试 US1，产出四类完整行程并持久化
5. 可先本地演示/交付

### Incremental Delivery

1. Setup + Foundational → 基础就绪
2. + US1 → 验证 → 交付（MVP）
3. + US2 → 验证 → 交付（实时调整 + 跨会话）
4. + Polish → 导出/删除/上云准备

### Parallel Team Strategy

- 单人：按 P1 → P2 → Polish 顺序执行
- 多人：Foundational 完成后，A 做 US1 后端、B 做 US1 前端、C 预研 US2

---

## Notes

- [P] 任务 = 不同文件、无依赖，可并行
- [Story] 标签用于追踪到具体用户故事
- 每个用户故事应可独立完成与测试
- 测试先写并确认失败后再实现（宪法 V）
- 每个任务或逻辑组完成后提交
- 停止点：任何 checkpoint 可停下独立验证故事
- 避免：含糊任务、同文件冲突、破坏故事独立性的跨故事依赖