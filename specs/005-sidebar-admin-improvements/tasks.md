---
description: "会话导航与管理员体验改进的任务清单"
---

# Tasks: 会话导航与管理员体验改进

**Input**: Design documents from `/specs/005-sidebar-admin-improvements/`

**Prerequisites**: `plan.md`、`spec.md`、`research.md`、`data-model.md`、`contracts/http-api.md`、`contracts/ui.md`、`quickstart.md`

**Tests**: 测试由规格的可验证性要求、规划中的 TDD 步骤与本清单明确要求驱动。每项实现前先写对应测试并运行确认因缺失新行为而失败；不得为了变绿而删除有效断言。完整预期见 `quickstart.md`。

**Organization**: US1 / US2 分别对应 P1 建号与自降保护，US3 / US4 对应 P2 标题与紧凑边栏。每个任务标红失败、最小实现和对应验证一起完成；不将真实模型质量与模拟模型测试混为一谈。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 表示仅可并行：没有未完成依赖，且与同批任务文件不冲突。
- **[Story]**: 只在用户故事阶段使用；Setup / Foundational / Polish 不使用故事标签。
- 路径均从仓库根目录开始；各 case 的特殊前提见依赖章节，不按工具称“Task”而按本清单任务 ID 派发。
- 数据模型字段约束只在引用的 `data-model.md` 定义一次，本清单不另造冲突的值。

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 保留已就绪的项目技术栈，准备目标目录并记录可复现基线，不安装新依赖。

- [x] T001 按 `specs/005-sidebar-admin-improvements/plan.md` 的 File Structure 创建 `backend/src/services/users/`、`backend/src/services/conversations/`、`frontend/src/components/conversations/` 目标目录；核实 Node ≥ 22.19、根/前后端依赖已安装，不改造构建配置，并将 2026-12-14 的后端 57 项、前端 56 项测试基线和建号未复现事实写入 `specs/005-sidebar-admin-improvements/research.md`（若已有记录仅核对不重复）。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 建立用户仓库原子写入边界与共享会话列表模块；这是 US1 / US2 不丢账号、US3 / US4 复用同一列表交互的基础。

**⚠️ CRITICAL**: 下列基础任务完成后才开始用户故事；不把单进程写队列当作跨进程存储事务。

### Tests for Foundational Infrastructure

- [x] T002 在 `backend/tests/unit/user-store.test.ts` 写并发回归测试：两个不同用户名通过 `Promise.all` 创建均保留，同规范化用户名仅成功一次，角色/密码并发更新不丢用户，失败之后队列仍可继续；运行 `npm --prefix backend test -- --run tests/unit/user-store.test.ts` 确认新测试对旧读—改—写实现失败。

### Implementation for Foundational Infrastructure

- [x] T003 新建 `backend/src/storage/write-queue.ts` 导出 `WriteQueue.run<T>(operation: () => Promise<T>): Promise<T>`，修改 `backend/src/services/auth/user.store.ts` 实现 `UserStore.mutate<T>((users) => Promise<{users, result}>): Promise<T>` 并将 `create`、角色与密码修改统一走串行读—改—写；抛出错误由调用者处理，不落明文账号。运行 T002 测试与 `npm --prefix backend run typecheck`。
- [x] T004 [P] 将 `frontend/src/components/SessionList.tsx` 移到 `frontend/src/components/conversations/SessionList.tsx`，保留 `frontend/src/components/SessionList.tsx` 的兼容 re-export，并迁移 `frontend/src/components/SessionList.test.tsx` 到 `frontend/src/components/conversations/SessionList.test.tsx`；暂不新增标题/网络行为，运行现有 SessionList、Sidebar 测试证明纯迁移无回归。

**Checkpoint**: 用户仓库写入串行、同名单次成功得到验证；所有用户故事可复用已有认证、存储、Pi 与会话列表接口。

---

## Phase 3: User Story 1 - 管理员可靠地创建账号 (Priority: P1) 🎯 MVP

**Goal**: 管理员可在一次真实请求中选择新用户角色，创建后立即看到列表并使用新凭据登录；失败能辨识和修正。

**Independent Test**: 仅部署本阶段及基础阶段，即可分别创建普通用户和管理员并登录；非法/重复/越权请求被拒绝，提交重复点击不创建第二条记录，列表刷新与成功提示跟真实结果一致。

### Tests for User Story 1

- [X] T005 [P] [US1] 写 `backend/tests/unit/account-service.test.ts`：覆盖 `AccountService.create` 的正常两类角色、缺省角色、非法用户名/短密码/非法角色/重名、普通用户越权、失败审计不泄密；按 `specs/005-sidebar-admin-improvements/data-model.md` 的 `User.username` 长度与字符、`User.passwordHash` 不落响应、`User.role` 枚举，以及既有密码校验 canonical 规则断言，运行该文件确认服务尚不存在的失败。
- [X] T006 [P] [US1] 写 `backend/tests/integration/admin-users.test.ts` 覆盖 `POST /api/users` 的可选角色与默认角色、`201` 后的新用户登录、列表账号投影、匿名 `401`、普通用户 `403`、非法输入 `400`、重复用户名 `409` 和重复响应记录；按 `data-model.md` 的 `User.id`、`User.createdAt`、`User.updatedAt`、`User.passwordHash` 验证响应身份和时间戳存在而密码散列及密码不出现，其余沿用 `contracts/http-api.md`。

### Implementation for User Story 1

- [X] T007 [US1] 创建 `backend/src/services/users/account.service.ts`，完成 T005 中 `AccountService.create(operator, input)` 的建号逻辑，通过 T003 mutation 原子判重/写入，并使用既有密码哈希与校验；复用/建立路由可辨识的领域错误类于同服务文件，日志不含密码。运行 T005、T002、后端 typecheck。
- [X] T008 [US1] 修改 `backend/src/api/users.routes.ts` 与 `backend/src/app.ts`，注入建号服务，处理可选 `role` 并映射成功及 T006 的错误状态；保留 `GET /users` 权限与脱敏投影，避免将密码哈希暴露给客户端。运行 T006、`npm --prefix backend test -- --run tests/integration/auth.test.ts` 与后端 typecheck。
- [X] T009 [US1] 新建 `frontend/src/components/admin/UserAdmin.test.tsx`，先覆盖角色默认普通用户、角色选择及请求 body；在 create Promise 未决时“创建中…”禁用且第二次点击仅请求一次；成功含新列表项/提示并清密码，失败保留输入/列表与 `role=alert`。同步修改 `frontend/src/services/auth.api.ts` 为 `createUser(username, password, role?)`；先运行该测试确认不存在对应交互。
- [X] T010 [US1] 修改 `frontend/src/components/admin/UserAdmin.tsx` 与 `frontend/src/App.tsx`：接收并传入 `currentUser`、实现 T009 表单/提交状态/成功失败反馈，沿用现有受控输入和可键盘访问的原生角色选择；不在请求返回前乐观创建列表记录。运行 `npm --prefix frontend test -- --run src/components/admin/UserAdmin.test.tsx src/App.test.tsx`。
- [X] T011 [US1] 运行本 MVP 门禁并将结果写入 `specs/005-sidebar-admin-improvements/quickstart.md`：`npm --prefix backend test -- --run tests/unit/user-store.test.ts tests/unit/account-service.test.ts tests/integration/admin-users.test.ts tests/integration/auth.test.ts`、`npm --prefix frontend test -- --run src/components/admin/UserAdmin.test.tsx src/App.test.tsx`、`npm --prefix backend run typecheck && npm --prefix frontend run build`，并对 T003、T005–T010 涉及的源文件运行 `npx biome check <文件列表>`。

---

## Phase 4: User Story 2 - 管理员无法撤销自己的管理权限 (Priority: P1)

**Goal**: 不论是否还有其他管理员、是否绕过界面构造请求，当前登录管理员都不能自降为普通用户；其他人合法的角色变更不受影响。

**Independent Test**: 有至少两个管理员时，本人降权按钮及直接 API 均被拒且角色/登录态不变；仍可降权另一位管理员，最后一名管理员与普通用户权限边界保持原有保护。

### Tests for User Story 2

- [X] T012 [US2] 写 `backend/tests/integration/admin-self-demotion.test.ts` 与 `backend/tests/unit/account-service.test.ts` 中的 `AccountService.setRole` 用例：在当前至少存在两名管理员时仍拒绝本人降权，比较的是 `data-model.md` 中 `User.id` 而不是用户名；断言返回 `400`、角色不变且令牌有效，覆盖并发降级不丢用户、其他管理员合法降级与最后管理员保护，运行这些测试证实旧实现可绕过。

### Implementation for User Story 2

- [X] T013 [US2] 在 `backend/src/services/users/account.service.ts` 实现 `AccountService.setRole(operator, targetId, role)`，并在同一 `UserStore.mutate` 中依据 `data-model.md` 的 `User.id`、`User.role` 及角色不变式检查本人和最后管理员，再更新仓库、吊销目标令牌及记录仅含 UUID/角色/分类的审计；修改 `backend/src/api/users.routes.ts` 走该服务，运行 T012 与 `backend/tests/integration/admin-role.test.ts`。
- [X] T014 [US2] 扩充 `frontend/src/components/admin/UserAdmin.test.tsx` 后修改 `frontend/src/components/admin/UserAdmin.tsx`：基于 `currentUser.id` 标识本人“当前账号”，禁用本人降权并提供“不能将自己降为普通用户”的可访问说明，保留他人角色按钮及失败反馈；运行 UserAdmin、App 前端测试，且确认禁用按钮不是唯一保护。
- [X] T015 [US2] 验证 US1 / US2 联用并将结果写入 `specs/005-sidebar-admin-improvements/quickstart.md`：运行 `backend/tests/integration/admin-users.test.ts`、`backend/tests/integration/admin-self-demotion.test.ts`、`backend/tests/integration/admin-role.test.ts`、`backend/tests/integration/auth.test.ts`、`frontend/src/components/admin/UserAdmin.test.tsx` 与 `frontend/src/App.test.tsx`，加后端 typecheck + 前端 build；对 `backend/src/services/users/account.service.ts`、`backend/src/api/users.routes.ts`、`frontend/src/components/admin/UserAdmin.tsx` 及对应测试运行 scoped Biome，核对 `specs/005-sidebar-admin-improvements/spec.md` FR-005–FR-008。

---

## Phase 5: User Story 3 - 会话首次退出后获得内容摘要标题 (Priority: P2)

**Goal**: 新会话首次切换、新建或登出后，使用首次已保存内容生成简短标题；不阻塞离开、不覆盖人工/已有摘要，失败能重试且不影响消息。

**Independent Test**: 使用注入假生成器与加密临时目录，不依赖 US1 的新建号界面或 US4 的紧凑栏，即能创建会话、首次离开生成标题、再次登录恢复、模拟失败重试并验证他人访问拒绝。

### Tests for User Story 3

- [X] T016 [P] [US3] 新建 `backend/tests/unit/conversation-store.test.ts`，先对旧密文缺少标题字段可读、owner-only 摘要及标题与消息原子合并写回归测试；覆盖 owner 投影与既有 `ConversationSummary.id`、`ConversationSummary.itineraryId`、`ConversationSummary.createdAt`、`ConversationSummary.updatedAt`，按 `data-model.md` 的 `Conversation.id`、`Conversation.userId`、`Conversation.messages`、`Conversation.title`、`Conversation.titleSource`、`Conversation.titleStatus` 及明文索引约束设置断言，证明旧存储缺行为而非测试期待错。
- [X] T017 [P] [US3] 新建 `backend/tests/unit/title-generator.test.ts`，模拟 Pi Responses/fetch：有效短语、引号换行清理、空白与 `stopReason/errorMessage` 拒绝、超时/Abort、可重试与非可重试分类；断言配置 `8_000ms`、最多两次重试、`maxRetryDelayMs=1_000`，错误消息与模型原文不进入日志或标题，上下文仅本人传入消息且不包含旅行工具。
- [X] T018 [P] [US3] 新建 `backend/tests/unit/title-service.test.ts`，覆盖空会话 `200` 无生成、有内容 `202` 后台执行、同任务去重、成功 `ready/auto`、失败 `failed` 重试、人工优胜、已有标题不变、非本人拒绝、30 秒超时与进程重启后不伪造 ready；包括等待在途聊天入库再取消息、消息/标题并发与人工覆盖的竞态用例，运行新旧矩阵明确先失败。
- [X] T019 [P] [US3] 新建 `backend/tests/integration/conversation-title.test.ts`，按 `contracts/http-api.md` 测试 `POST /api/conversations/:id/title` 和 `PUT /api/conversations/:id/title`：重复命令、合法与非法人工标题、重试、聊天消息与标题合并、其他用户统一 `404`、`GET /api/conversations` 的状态投影；按 `data-model.md` 的 `ConversationSummary.title`、`ConversationSummary.titleSource`、`ConversationSummary.titleStatus`、`Conversation.itineraryId`、`Conversation.createdAt`、`Conversation.updatedAt` 约束响应与原始存储。
- [X] T020 [P] [US3] 修改 `frontend/src/services/api.test.ts`（不存在则创建）和 `frontend/src/components/conversations/SessionList.test.tsx`：测试 `requestConversationTitle`、`renameConversation`、`retryConversationTitle` 的 HTTP 方法、keepalive、鉴权及 202 不冒充 ready；旧缺省字段日期回退、失败条目能打开/重试、人工编辑可取消/保存、长标题 accessible name 完整，先跑测试确认接口/交互尚缺失。

### Implementation for User Story 3

- [X] T021 [US3] 修改 `backend/src/domain/types.ts` 与 `backend/src/storage/conversation.store.ts`：按 `data-model.md` 的 `Conversation.title` / `titleSource` / `titleStatus` 为密文加默认兼容及合法提交字段，实现 `ConversationStore.update(id, mutator)` 的串行合并与 owner 投影；按 `ConversationSummary.title` / `titleSource` / `titleStatus` 返回列表，保持 `ConversationSummary.id`、`itineraryId`、`createdAt`、`updatedAt` 既有结构，索引不写标题。跑 T016 和既有存储/隔离测试。
- [X] T022 [US3] 新建 `backend/src/services/conversations/pi-title-generator.ts`，直接复用 `backend/src/services/llm/models.ts` 的 `buildModels`，按 `plan.md` R5 与 `contracts/http-api.md` 约定使用 `models.completeSimple()`；实行自动输出上限及 `data-model.md` 的 `TitleGenerator.generateTitle(input)` 接口、超时重试和错误分类，绝不引入第二套 SDK。跑 T017 和 `backend/tests/unit/http.test.ts`。
- [X] T023 [US3] 新建 `backend/src/services/conversations/title.service.ts` 实现 `requestTitle(userId, conversationId)`、`putTitle(userId, conversationId, title)`、in-flight 查询/清理和 owner 校验；真正依据 `data-model.md` 的 Conversation 状态转换与 `TitleGenerator` 约束，30 秒任务中止，后台异常按 data-model.md 状态机捕获为 failed；在途聊天产生的生成异常不被错误地混成消息异常，不写死 ready。实现基于以保存内容生成而不是内存口述或第一条消息截断，跑 T018。
- [X] T024 [US3] 修改 `backend/src/api/routes.ts` 与 `backend/src/app.ts` 装配标题服务，同时保留消息生成打断语义：维护每会话聊天写入 Promise 供 T023 等待，以 `ConversationStore.update` 合并消息而不覆盖标题；实现 `POST` / `PUT title` 契约及 SSE 保存结果回归，使用 `data-model.md` 中 `Conversation.title` 的人工长度和来源规则校验。跑 T019、`backend/tests/integration/conversation-bootstrap.test.ts`、`isolation.test.ts` 及全后端测试。
- [X] T025 [US3] 修改 `frontend/src/types.ts` 与 `frontend/src/services/api.ts`，落实 `data-model.md` 的 `ConversationSummary` 可空标题/来源/状态及 `contracts/http-api.md` 的标题请求和错误的共享解析；实现 keepalive 可传入、现有 SSE signal 不退化，不将 failed 原错误作为标题显示。跑 T020 的 API 测试。
- [X] T026 [US3] 修改 `frontend/src/components/conversations/SessionList.tsx` 实现 T020 列表显示、重试和人工标题保存/取消回调，遵循 `contracts/ui.md` 的生成/失败文字、可访问名及 `data-model.md` 的 `Conversation.titleSource`（人工不被自动覆盖）和 `Conversation.titleStatus`；保持 `frontend/src/components/SessionList.tsx` 兼容导出，跑 SessionList / Sidebar 测试。
- [X] T027 [US3] 先扩充 `frontend/src/views/ChatView.test.tsx` 验证未决标题 Promise 不阻塞打开/新建、ready 不重发、generating 去重、失败可重试、刷新不生成，且 1 秒轮询只发生在 generating、35 秒停止与卸载清理；再修改 `frontend/src/views/ChatView.tsx` 合并列表定时更新与离开前的发令，运行该测试。
- [X] T028 [US3] 先扩充 `frontend/src/App.test.tsx`，验证切换视图、打开/新建及登出共用 `ChatViewHandle.leaveConversation({keepalive})` 路径、无标题时启动、manual/auto ready 不触发，失败不阻断；然后修改 `frontend/src/App.tsx`、`frontend/src/auth.tsx` 及 `frontend/src/services/auth.api.ts`，使用同源 Bearer keepalive 发令，等待接受而非模型；登出删除旧用户列表状态、轮询与选择，user B 无 user A 数据，跑 App、ChatView、auth 相关前端测试。
- [X] T029 [US3] 运行标题全量验证并将结果写入 `specs/005-sidebar-admin-improvements/quickstart.md`：`npm --prefix backend test -- --run tests/unit/conversation-store.test.ts tests/unit/title-generator.test.ts tests/unit/title-service.test.ts tests/integration/conversation-title.test.ts tests/integration/conversation-bootstrap.test.ts tests/integration/isolation.test.ts`、`npm run frontend:test`、`npm run backend:typecheck`、`npm run frontend:build` 与 T016–T028 文件 scoped Biome；检查 `DATA_DIR/conversations/index.json` 不含标题/目的地/消息，对照 spec FR-009–FR-015 勾验边界。

---

## Phase 6: User Story 4 - 左侧边栏可展开与收起 (Priority: P2)

**Goal**: 桌面可切换 260px 完整栏与 72px 紧凑栏；收起后导航和账户入口仍可访问，手机继续可操作抽屉且按当前用户保存偏好。

**Independent Test**: 单独部署本故事即可通过既有日期会话列表演示展开/收起、跨视图/刷新偏好保持；无需任何标题生成服务成功即可操作核心导航，375px 与键盘均不丢失入口。

### Tests for User Story 4

- [X] T030 [P] [US4] 新建 `frontend/src/components/nav/sidebar-preference.test.ts`，覆盖 `readSidebarCollapsed(userId)` / `writeSidebarCollapsed(userId, collapsed)` 的按用户键、缺省/非法值展开、localStorage 缺失/抛错降级及切换用户隔离；按 `data-model.md` 的 `SidebarPreference.key`、`SidebarPreference.value`、`SidebarPreference.scope` 精确引用文件对应条目，先运行测试确认工具未实现。
- [X] T031 [P] [US4] 扩充 `frontend/src/components/nav/Sidebar.test.tsx` 覆盖两种形态的展开/折叠按钮 aria-expanded/controls、将焦点移到对应切换按钮、收起时仍可访问聊天/行程/新会话/会话/改密/管理/主题/登出、`aria-current`、长列表滚动容器与标题 tooltip；按 `contracts/ui.md` 检查 admin-only 入口、手机选择关闭，运行这些测试证实旧组件无能力。

### Implementation for User Story 4

- [X] T032 [US4] 新建 `frontend/src/components/nav/sidebar-preference.ts` 实现 T030 协议，键严格按 `data-model.md` 的 `SidebarPreference` 用当前用户 UUID 隔离，值仅 `"true"` / `"false"`，不存会话内容/凭据；read/write 都容错以不阻塞导航，运行 T030。
- [X] T033 [US4] 修改 `frontend/src/components/nav/Sidebar.tsx`，接收当前用户并使用 T032 偏好、T031 可访问行为、`plan.md` 的 Tailwind 宽度及现有 lucide 图标，紧凑栏的 session 项继续调用 T004/T026 提供的回调，不制作第二层桌面遮罩或无标题数字按钮；保留手机既有抽屉，跑 T031 和 SessionList 测试。
- [X] T034 [US4] 修改 `frontend/src/App.tsx` 将 `user` 传入 Sidebar 并在 user 变化时清理前一用户视图/聊天状态，扩充 `frontend/src/App.test.tsx` 覆盖跨视图/重挂载保留、用户切换不串偏好；运行前端全测试、`npm --prefix frontend run build`、US4 scoped Biome，并结合快速验收中的 375px/键盘测试对照 spec FR-016–FR-020。

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 完成真实接线、隐私与既有能力的跨故事验证，避免用局部 DOM 或假模型代替交付证据。

- [ ] T035 按 `specs/005-sidebar-admin-improvements/quickstart.md` 在新的临时 `DATA_DIR` 和专用测试账号启动既有后端/前端，运行 Playwright（使用根目录现有 `@playwright/test`，不安装新库）实际验证建号后新凭据登录、双管理员时直接请求本人降权仍 `400`、首次切换/登出触发、重试、侧栏桌面及 375px/键盘；服务关闭后将结果、截图路径或失败输出记录到 `specs/005-sidebar-admin-improvements/quickstart.md`，不接触生产数据。
- [X] T036 [P] 在 `specs/005-sidebar-admin-improvements/quickstart.md` 记录验证报告：执行 `npm run backend:typecheck && npm run backend:test && npm run frontend:test && npm run frontend:build`；记录实际测试数，对全部本特性改变的源码/测试逐一运行 `npx biome check <文件列表>` 并对照 `spec.md` FR-001–FR-020 与宪法 I–V 检查。若命令失败必须保留失败输出、修复本特性问题再重跑；不借全仓 87 个既有 lint 问题掩盖新增问题。
- [ ] T037 在 `specs/005-sidebar-admin-improvements/quickstart.md` 记录真实模型验收：真实 DeepSeek 冒烟及 20 主题/标题辨识度评估必须在用户明确批准费用及发送的测试语料后进行；执行前在同一文件标注“未执行真实模型验收”，获批后实测 SC-003 / SC-004，未获批则清楚保留该项未完成，不用 T017 假 fetch 或 T019 假生成器替代真实模型质量结论。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 已就绪，无外部新依赖，可立即完成。
- **Foundational (Phase 2)**: T002 → T003；T004 可与用户仓库测试/改造并行，因为它只移动前端列表文件。为了统一故事阻塞规则，所有故事在 Phase 2 checkpoint 后再启动。
- **US1 (Phase 3)**: 先红测 T005/T006 和 T009，再按 T007 → T008、T010 完成真实接线，T011 是 MVP 验收。
- **US2 (Phase 4)**: 依赖 T007 的账号服务与 T010 当前用户接线；T012 → T013 → T014 → T015。不得与 T007/T008 并行覆盖相同文件。
- **US3 (Phase 5)**: 业务上独立于 US1/US2，可在 Phase 2 后另一执行者顺序推进。后端 T016–T019 红测可并行，T021/T022 文件不冲突可并行，之后 T023 → T024；前端 T020 红测后 T025 → T026 → T027 → T028；T029 汇总。
- **US4 (Phase 6)**: 依赖 T004 会话列表迁移；T030/T031 红测可并行，T032 → T033 → T034。涉及 T026 的紧凑会话交互已完成后才联调该项，但局部图标/首选可以被 mock 独立测试。
- **Polish (Phase 7)**: 目标故事全部完成后运行；T036 的纯静态/自动回归可与 T035 浏览器测试并行，但两者最终实际结果都需汇总。T037 需用户对外部收费的单独批准。

### Independent Test Criteria

- **US1**: 管理员两类新账号成功后立即可登录，重复/非法/越权建号失败，失败再重试成功且不重复；前端真实列表与提示对应服务端结果。
- **US2**: 存在两个管理员时本人降权在 API 与界面均拒绝，他人合法角色变更与令牌规则不受影响。
- **US3**: 不依赖建号/紧凑栏，以假生成器完成首次离开、后台完成、持久标题、失败重试、人工优先及 owner 隔离；消息/标题竞态均保留。
- **US4**: 以已有项目登录与会话列表 mock，无需模型，切换/刷新/用户切换偏好正确且所有入口可用。

### Parallel Opportunities

- Phase 2：T003 与 T004。
- US1：T005 与 T006；不要并行 T007/T013 或 T010/T014，因为均修改相同核心文件。
- US3：T016、T017、T018、T019、T020 各写不同测试文件可并行；T021/T022 可并行，其余按服务/路由/前端链串行。
- US4：T030 与 T031 可并行；T032 与 T033 应在各自测试完成后衔接，不能同是第一批。
- Cross-story：US1/US2 一队、US3 一队可在 Phase 2 后并行，但 `backend/src/app.ts` 只能由一方集成或在后续合并；为当前单工作区默认按严格顺序执行。
- Phase 7：T035 与 T036 可并行，T037 仅在用户批准后。

---

## Parallel Example: User Story 1

```text
flash subagent: 执行 T005，仅编写 backend/tests/unit/account-service.test.ts 并报告失败证据。
flash subagent: 执行 T006，仅编写 backend/tests/integration/admin-users.test.ts 并报告失败证据。
主 agent: 收齐红测结论后派发 T007 → T008，不复制长日志。
```

## Parallel Example: User Story 3

```text
flash subagent: 执行 T016（conversation-store.test.ts）。
flash subagent: 执行 T017（title-generator.test.ts）。
flash subagent: 执行 T018（title-service.test.ts）。
主 agent: 等待测试结论后按 T021/T022 → T023 → T024 推进，防止 API 与状态机签名冲突。
```

## Parallel Example: User Story 4

```text
flash subagent: 执行 T030（sidebar-preference.test.ts）。
flash subagent: 执行 T031（Sidebar.test.tsx）。
主 agent: 再派发 T032 → T033 → T034，以求偏好接口与渲染可访问性一致。
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. 完成 T001–T011，含仓库并发、真实建号 API、登录回程、前端请求和提交中保护。
2. 在 T011 独立验收；可以此前端重启与隔离数据目录演示，不宣称复现不了的原环境问题已被根因修复。
3. 立即继续 T012–T015 完成同为 P1 的自降保护，作为管理员能力完整可交付的最小范围。

### Incremental Delivery

1. 基础账号 MVP → 自降保护回归。
2. 加密标题/生成服务 → HTTP 契約 → 列表/首次退出/登出 → 隔离与失败回归。
3. 用户作用域偏好 → 桌面紧凑和手机抽屉 → 键盘与长列表。
4. 全量验证与可选、需批准的真实模型验收。

### Execution Note

- 每个子代理仅负责被派发任务及文件，阅读相关 spec/plan/data-model/contracts；主 agent 审查结果、链接不一致时先修正再派发。
- 反馈只回传改动文件、测试命令与实际 pass/fail；不要把完整源文件和长日志回灌主会话。
- 不将 curl/DOM 检查权限禁用当越权测试，不把 202 当模型完成。
- 提交仅在用户明确请求后进行；任何开始新分支/推送/PR 均需遵循会话授权。

---

## Notes

- 本任务清单采用 TypeScript strict 和已有包，不新增 React 状态库、数据库或模型提供方。
- `data-model.md` 是字段约束的唯一规范；`contracts/http-api.md` 是 HTTP 状态码与 DTO 的唯一规范；`quickstart.md` 是运行验收唯一入口。
- 历史日期标题不批量回填；单实例加密文件写入，未实现多后端并发共享文件夹。
- 用户管理员建号本机已返回 201 未复现，不将 T035 的回归通过反向伪装成根因证明。
- 所有测试任务先红后绿；失败证据、后续全测与外部未执行边界都要如实报告。
