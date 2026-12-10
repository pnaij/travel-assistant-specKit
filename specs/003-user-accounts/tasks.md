# Tasks: 用户账号与会话隔离

**Input**: Design documents from `/specs/003-user-accounts/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: 本功能涉及认证、权限与隐私落盘，属项目宪法 V（可验证性）与 IV（隐私不落明文）明确要求的关键路径，故按 plan.md 纳入单元与集成测试任务（非「未要求而加测」）。

**Organization**: 任务按用户故事分组，便于逐故事独立实现与验收。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行（不同文件，无未完成依赖）
- **[Story]**: 所属用户故事（US1/US2/US3/US4）
- 描述中带上精确文件路径

## Path Conventions

- 后端：`backend/src/`、`backend/tests/`
- 前端：`frontend/src/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 环境配置、错误码、领域类型等基础骨架

- [X] T001 在 `backend/src/config/env.ts` 增加 `adminUsername`/`adminPassword` 初始管理员引导配置（从 `ADMIN_USERNAME`/`ADMIN_PASSWORD` 读取，可选，用于空库时创建首位管理员）。
- [X] T002 在 `backend/src/api/errors.ts` 增加 `UNAUTHORIZED`/`FORBIDDEN`/`CONFLICT` 错误码及 `unauthorized()`/`forbidden()`/`conflict()` 构造器。
- [X] T003 [P] 在 `backend/src/domain/types.ts` 增加 `Role = "admin" | "user"`、`User`、`SessionToken`（内存概念），并给 `Conversation` 增加 `userId`、给 `Itinerary` 增加 `userId` 字段（字段约束以 [data-model.md](data-model.md) 的 `User.role`、`User.username`、`Itinerary.userId`、`Conversation.userId` 为准）。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 认证与账号基础设施——任何用户故事开始前必须完成

**⚠️ CRITICAL**: 本阶段完成前不得开始任何用户故事

- [X] T004 [P] 实现 `hashPassword`/`verifyPassword`（`node:crypto` 的 `scrypt` + 每用户随机盐 + `timingSafeEqual` 常量时间比较）于 `backend/src/services/crypto/password.ts`（哈希形态以 [data-model.md](data-model.md) 的 `User.passwordHash` 为准）。
- [X] T005 [P] 在 `backend/tests/unit/auth.test.ts` 编写密码哈希单元测试：加盐唯一、往返可验证、错误密码被拒绝。
- [X] T006 实现加密用户仓库 `createUserStore`（create/list/findByUsername/setRole/setPassword/resetPassword，整份列表 AES-256-GCM 落 `users.enc`）于 `backend/src/services/auth/user.store.ts`（用户名唯一与规范化、角色枚举以 [data-model.md](data-model.md) 的 `User.username`、`User.role` 为准；复用 `backend/src/services/crypto/cipher.ts`）。依赖 T003、T004。
- [X] T007 实现认证服务 `createAuthService`（`login`/`logout`/`changePassword`/签发与吊销不透明令牌、内存令牌 Map、`revokeUserTokens`）于 `backend/src/services/auth/auth.service.ts`。依赖 T006。
- [X] T008 实现 `requireAuth`/`requireAdmin` 中间件与 `getCurrentUser`（解析 `Authorization: Bearer <token>`）于 `backend/src/api/auth.middleware.ts`。依赖 T007。
- [X] T009 [P] 在 `backend/tests/unit/user-store.test.ts` 编写用户仓库单元测试：重复用户名拒绝、用户名规范化、角色变更、密文文件不含明文用户名。

**Checkpoint**: 认证基座就绪，用户故事可并行开工

---

## Phase 3: User Story 1 - 管理员创建账号与用户登录 (Priority: P1) 🎯 MVP

**Goal**: 首位管理员经初始化产生；管理员创建账号；用户以用户名+密码登录并建立会话。

**Independent Test**: 配置 `ADMIN_USERNAME`/`ADMIN_PASSWORD` 启动，管理员登录取得令牌 → 以管理员令牌创建用户 alice → alice 用初始密码登录成功、错误密码被拒。

### Tests for User Story 1

- [X] T010 [P] [US1] 在 `backend/tests/integration/auth.test.ts` 编写集成测试：首个管理员引导、登录成功/错误密码（401 通用提示）/参数校验、管理员建号、重复用户名 409、普通用户无自助注册。

### Implementation for User Story 1

- [X] T011 [US1] 在 `backend/src/app.ts`（或 `backend/src/index.ts`）实现空库时按 `ADMIN_USERNAME`/`ADMIN_PASSWORD` 创建首位管理员；未配置则跳过。
- [X] T012 [US1] 在 `backend/src/api/auth.routes.ts` 实现 `POST /auth/login`、`GET /me`、`POST /auth/logout`（登录签发令牌；登出吊销当前令牌）。契约见 [contracts/api.md](contracts/api.md)。
- [X] T013 [US1] 在 `backend/src/api/users.routes.ts` 实现 `POST /users`（仅管理员可创建账号，重复用户名返回 409）。
- [X] T014 [US1] 在 `backend/src/app.ts` 挂载 `auth.routes` 与 `users.routes`，并装配 `authService`/`userStore` 依赖。
- [X] T015 [P] [US1] 在 `frontend/src/services/auth.api.ts` 实现登录/登出/`/me` 客户端调用与令牌持有。
- [X] T016 [P] [US1] 在 `frontend/src/auth.tsx` 实现用户态上下文（持有 `token`/`user`，暴露登录/登出/刷新当前用户）。
- [X] T017 [US1] 在 `frontend/src/components/auth/Login.tsx` 实现登录表单（用户名/密码、错误提示）。依赖 T016。
- [X] T018 [US1] 在 `frontend/src/services/api.ts` 为现有 fetch 统一注入 `Authorization: Bearer` 并处理 401（跳回登录）。
- [X] T019 [US1] 在 `frontend/src/App.tsx` 增加登录门控：未登录显示 `Login`，已登录显示既有聊天界面。
- [X] T020 [P] [US1] 在 `frontend/src/components/auth/Login.test.tsx` 编写登录表单与门控组件测试。

**Checkpoint**: 账号创建 + 登录链路端到端可用

---

## Phase 4: User Story 2 - 会话与数据按用户隔离 (Priority: P1)

**Goal**: 会话与行程按归属用户隔离并跨登录持久化；他人资源不可见、不可操作。

**Independent Test**: 两个账号各生成会话与行程，交叉访问对方会话/行程全部返回 404 或空列表，且各自重新登录后仍能列出并继续自己的历史。

### Tests for User Story 2

- [X] T021 [P] [US2] 在 `backend/tests/integration/isolation.test.ts` 编写集成测试：双用户交叉访问会话/行程被拒、列表仅含本人、跨登录后历史仍可读。

### Implementation for User Story 2

- [X] T022 [US2] 在 `backend/src/storage/encrypted-store.ts` 为行程保存/加载/索引增加归属（`Itinerary.userId`、索引 `ownerId`）并在 `backend/src/services/itinerary/itinerary.service.ts` 使 `list`/`get`/`remove` 按当前用户过滤（归属字段以 [data-model.md](data-model.md) 的 `Itinerary.userId` 为准）。
- [X] T023 [US2] 新建 `backend/src/storage/conversation.store.ts` 实现会话加密持久化（save/list/load，消息正文加密，归属与关联行程），字段以 [data-model.md](data-model.md) 的 `Conversation.userId` 为准。
- [X] T024 [US2] 在 `backend/src/api/routes.ts` 为会话/行程路由叠加 `requireAuth` 与归属校验（越权返回 404），新增 `GET /conversations` 本人会话列表，并在建会话/发消息时落盘会话历史、`GET /conversations/:id/messages` 改为读持久化历史。
- [X] T025 [P] [US2] 在 `frontend/src/services/api.ts` 增加 `listConversations`/`getConversationMessages` 客户端调用。
- [X] T026 [US2] 在 `frontend/src/components/SessionList.tsx` 实现本人会话列表（列出/继续已存会话、新建会话），并在 `frontend/src/App.tsx` 接入。
- [X] T027 [P] [US2] 在 `frontend/src/components/SessionList.test.tsx` 编写会话列表渲染测试。

**Checkpoint**: 隔离 + 持久化生效，双用户互不可见的隐私边界成立

---

## Phase 5: User Story 3 - 修改自己的密码 (Priority: P2)

**Goal**: 登录用户验证当前密码后修改密码，旧密码即时失效并吊销本人全部令牌。

**Independent Test**: 用户改密后退出，旧密码登录失败、新密码登录成功；改密前签发的旧令牌全部失效。

### Tests for User Story 3

- [X] T028 [P] [US3] 在 `backend/tests/integration/change-password.test.ts` 编写集成测试：正确改密、当前密码错被拒、新密码不合规被拒、改密后旧令牌失效。

### Implementation for User Story 3

- [X] T029 [US3] 在 `backend/src/api/auth.routes.ts`（复用 `authService`）实现 `POST /auth/change-password`，改密成功吊销该用户全部令牌。契约见 [contracts/api.md](contracts/api.md)。
- [X] T030 [P] [US3] 在 `frontend/src/components/auth/ChangePassword.tsx` 实现修改密码表单，并在 `frontend/src/services/auth.api.ts` 增加 `changePassword` 调用。
- [X] T031 [US3] 在 `frontend/src/App.tsx` 提供改密入口（用户菜单/设置区）。

**Checkpoint**: 改密闭环可用且旧凭据安全失效

---

## Phase 6: User Story 4 - 管理员手动分配权限 (Priority: P2)

**Goal**: 管理员为用户授予/撤销管理员角色，并可重置他人密码；始终至少保留一名管理员。

**Independent Test**: 管理员把普通用户升为管理员后可管理用户，降回普通用户后立即失去管理权限；撤销最后一名管理员被拒。

### Tests for User Story 4

- [X] T032 [P] [US4] 在 `backend/tests/integration/admin-role.test.ts` 编写集成测试：授予/撤销管理员角色、普通用户越权 403、最后一名管理员保护。

### Implementation for User Story 4

- [X] T033 [US4] 在 `backend/src/api/users.routes.ts` 实现 `GET /users`、`PATCH /users/:id/role`、`POST /users/:id/reset-password`（仅管理员；角色变更即时生效；重置密码后吊销该用户全部令牌；拒绝撤销最后一名管理员），并写入不含明文的安全审计日志（操作者/对象/时间/动作）。契约见 [contracts/api.md](contracts/api.md)。
- [X] T034 [P] [US4] 在 `frontend/src/components/admin/UserAdmin.tsx` 实现管理员面板（列出/创建用户、设角色、重置密码）。
- [X] T035 [US4] 在 `frontend/src/App.tsx` 当 `user.role === "admin"` 时展示管理员入口。

**Checkpoint**: 权限管理闭环可用

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 跨故事的安全与质量收尾

- [X] T036 [P] 审计所有日志调用点（`backend/src/services/logging.ts` 在 auth/storage/routes 的使用）：确保不出现在明文用户名、密码、会话正文。
- [X] T037 [P] 运行 `npm run backend:typecheck`、`npm run backend:test`、`npm run frontend:test`、`npm run lint`，并按 [quickstart.md](quickstart.md) 的 9 步手工脚本核查端到端行为，修复发现的问题。
- [X] T038 [P] 对认证/授权路径做安全复查：常量时间比较、令牌熵充足、密钥与初始凭据不提交仓库、越权统一 404 不泄露资源存在性。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖，可立即开工
- **Foundational (Phase 2)**: 依赖 Setup 完成——阻塞所有用户故事
- **User Stories (Phase 3–6)**: 依赖 Foundational 完成
- **Polish (Phase 7)**: 依赖目标用户故事完成

### User Story Dependencies

- **US1 (P1)**: Foundational 后即可开工，无其它故事依赖（MVP）
- **US2 (P1)**: Foundational 后即可开工；复用 US1 的 `requireAuth` 与登录态，但可独立验收
- **US3 (P2)**: 复用 US1 的认证服务；可独立验收
- **US4 (P2)**: 复用 US1 的 `/users` 与认证服务；可独立验收

### Within Each User Story

- 测试先写并在实现前确认失败
- 模型/存储 → 服务 → 路由端点 → 前端接入
- 故事完成后进入下一优先级

### Parallel Opportunities

- Setup 中所有 [P] 可并行；Foundational 中 [P] 可并行
- Foundational 完成后，US1–US4 可由不同开发者并行推进
- 同一故事内，不同文件的任务（标 [P]）可并行

---

## Parallel Example: User Story 1

```bash
# 前端独立文件并行：
Task: "T015 [P] [US1] 实现登录/登出//me 客户端调用 frontend/src/services/auth.api.ts"
Task: "T016 [P] [US1] 实现用户态上下文 frontend/src/auth.tsx"
Task: "T020 [P] [US1] 登录表单组件测试 frontend/src/components/auth/Login.test.tsx"
```

---

## Implementation Strategy

### MVP First (仅 US1)

1. 完成 Phase 1：Setup
2. 完成 Phase 2：Foundational（关键，阻塞全部故事）
3. 完成 Phase 3：US1（账号创建 + 登录）
4. **停下验证**：独立验收 US1（首个管理员引导 → 建号 → 登录）
5. 可先演示/交付

### Incremental Delivery

1. Setup + Foundational → 基座就绪
2. 加 US1 → 独立验收 → 演示（MVP）
3. 加 US2 → 隔离与持久化生效（核心隐私价值）
4. 加 US3、US4 → 改密与权限管理
5. 每个故事独立增值，不破坏既有故事

### Parallel Team Strategy

- 一名开发者收口 Setup + Foundational
- Foundational 完成后：A 做 US1、B 做 US2、C 做 US3/US4
- 各故事独立验收后合并

---

## Notes

- [P] = 不同文件、无未完成依赖；[Story] 标注任务归属
- 字段约束一律引用 [data-model.md](data-model.md) 的 `Entity.field`，不在此重复
- 每个故事完成后停到 checkpoint 独立验证
- 提交按任务或逻辑组进行