# Implementation Plan: 会话导航与管理员体验改进

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Branch**: `bugfix/jianp_20261214`（实际 Git 分支；规格目录 `005-sidebar-admin-improvements`） | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

**Input**: 特性规格与 [研究结论](research.md)、[数据模型](data-model.md)、[HTTP 契约](contracts/http-api.md)、[UI 契约](contracts/ui.md)

**Goal:** 恢复可验证的管理员建号、禁止管理员自降，在首次离开新会话后生成隔离且可重试的摘要标题，并提供保留所有入口的紧凑侧栏。

**Architecture:** 沿用 Express + React 与加密文件仓库，不新增数据库、模型 SDK、状态库或导航框架。用户仓库以串行原子变更修复写入竞态，会话以原子合并协调标题与消息；标题由一次性 Pi `completeSimple` 调用异步生成，前端只发命令并应用列表变化。侧栏由用户作用域本地偏好驱动桌面紧凑模式和既有手机抽屉。

**Tech Stack:** Node ≥ 22.19、TypeScript strict、Express 5、Pi AI 1.7 DeepSeek provider、AES-GCM 文件仓库、React 18、Vite 5、Tailwind 4、lucide-react、Vitest、Testing Library、Playwright。

## Global Constraints

- 后端及新脚本使用 TypeScript strict，复用 Pi；不得增加另一套 Agent 循环或 SDK。
- 标题、消息、用户名等敏感信息必须以现有 AES-GCM 文件加密落盘；不得加入明文 `index.json`，日志不得含标题、正文、密码或原始模型错误正文。
- 标题单次模型调用 `8_000ms` 超时、最多 2 次退避抖动重试、重试等待上限 `1_000ms`，任务总上限 `30s`；非可重试错误、空返回和非正常停止必须失败。
- 标题生成不阻塞切换、新会话和登出；成功后不自动覆盖人工或已生成标题。历史上已经日期命名的会话不批量回填。
- 单实例仓库串行写不是跨机器事务；不支持多个后端副本共享 `DATA_DIR`。
- 不提交 `.env`、真实对话或真实密钥。真实模型冒烟调用需单独得到用户批准；本次规划没有产生模型费用。
- 用户/会话/界面偏好隔离保留；他人会话标题操作统一 `404`。
- 全仓 lint 有 87 个既有错误；对本次改变文件使用 Biome，不顺手格式化无关文件。

## Review Focus

1. 有两个管理员时，构造自降请求仍必须被拒绝且角色不变：Task 2 API 测试 + Task 3 界面测试双重约束，且操作者用认证上下文 ID 比较。
2. 标题生成恰逢消息入库或人工改名：Task 4 的原子更新测试确保结果只修改标题，Task 6 检查重复与人工任务优胜。
3. 登出或快速切换时模型调用不能拖住登出/导航：Task 8 测试在标题 Promise 未决时验证用户已离开；失败仍可手动重试。
4. 旧加密会话没有标题字段或明文索引只有旧条目：Task 4 兼容测试断言日期回退且没有平白发起请求。
5. 紧凑侧栏和 375px 抽屉不能让重要入口消失或键盘焦点落入隐藏节点：Task 9/10 覆盖键盘、宽屏与窄屏。

## File Structure

```text
backend/src/
├── domain/types.ts                          # Conversation 标题字段及 owner 关联
├── api/users.routes.ts                      # 建号角色、本人降权保护
├── api/routes.ts                            # 标题命令、原子保存、会话任务协调
├── app.ts                                   # 标题服务与仓库 DI
├── services/users/account.service.ts         # 建号/角色业务与原子仓库规则
├── services/conversations/title.service.ts   # 标题生成任务与去重、状态机
├── services/conversations/pi-title-generator.ts # Pi 单次补全、超时、输出校验
├── services/auth/user.store.ts              # 用户列表原子变更
└── storage/
    ├── conversation.store.ts                # 密文标题、原子 update、owner 摘要
    └── write-queue.ts                       # 仓库单写者队列
backend/tests/
├── unit/user-store.test.ts / account-service.test.ts
├── unit/conversation-store.test.ts / title-generator.test.ts
└── integration/admin-users.test.ts / conversation-title.test.ts
frontend/src/
├── components/admin/UserAdmin.tsx
├── components/conversations/SessionList.tsx  # 从原 SessionList 迁移职责，保留导出兼容
├── components/nav/Sidebar.tsx / sidebar-preference.ts
├── views/ChatView.tsx                       # 首次离开、生成中列表、重试/编辑回调
├── services/api.ts / auth.api.ts            # 标题与建号契约
├── auth.tsx                                 # 登出前发出 keepalive 标题命令
├── App.tsx                                  # 当前用户 ID、统一登出/视图接线
└── types.ts
frontend/src/components/admin/UserAdmin.test.tsx
frontend/src/components/conversations/SessionList.test.tsx
frontend/src/components/nav/Sidebar.test.tsx / sidebar-preference.test.ts
frontend/src/views/ChatView.test.tsx / App.test.tsx
```

## Implementation Sequence

> 本节 `Task 1`–`Task 10` 是计划阶段的执行分组编号，用于按依赖展开实现；实际派发与勾选仍以 `tasks.md` 的 `T001`–`T037` 为准。

### Task 1: 仓库原子写入与建号回归证据

**Files:** `backend/src/storage/write-queue.ts`、`backend/src/services/auth/user.store.ts`、`backend/tests/unit/user-store.test.ts`、`backend/tests/integration/auth-world.ts`。

**Interfaces:** `WriteQueue.run<T>(operation: () => Promise<T>): Promise<T>`；`UserStore.mutate<T>(operation: (users: User[]) => Promise<{users: User[]; result: T}>): Promise<T>`，所有 `create` / `setRole` / 密码修改走这个入口；测试 world 支持注入 `AccountService` / `TitleService` 而不改变默认工厂。

- [ ] 写失败测试：两个不同用户名 `Promise.all(create)` 均保留、同规范化用户名仅成功一次；并发角色/密码更新不丢用户。同期对照旧 `POST /api/users` 和浏览器结果记录已成功（非失败假设）。
- [ ] `npm --prefix backend test -- --run tests/unit/user-store.test.ts tests/integration/auth.test.ts` 验证新并发用例先失败，不掩盖错误。
- [ ] 实现小队列捕获并重新抛出错误，失败任务不阻塞后续任务；令 repository 中读—改—写在同一 `run` 内完成。
- [ ] 原行为测试必须仍通过；文件不存在、重复用户名、密文不含用户名继续符合既有测试。
- [ ] `npx biome check backend/src/storage/write-queue.ts backend/src/services/auth/user.store.ts backend/tests/unit/user-store.test.ts`；执行可独立验证的用户仓库任务提交（需用户明确允许 commit 时才实际 commit）。

### Task 2: 账号业务规则与 API 权限

**Files:** `backend/src/services/users/account.service.ts`、`backend/src/api/users.routes.ts`、`backend/src/app.ts`、`backend/tests/unit/account-service.test.ts`、`backend/tests/integration/admin-users.test.ts`。

**Interfaces:** `AccountService.create(operator: User, input: {username: string; password: string; role?: Role}): Promise<User>`；`AccountService.setRole(operator: User, targetId: string, role: Role): Promise<User>`；仅返回脱敏 account view。新增 `role` 缺省 `user`。

- [ ] 写业务及 API 失败矩阵：管理员创建普通用户/管理员 `201` 并登录；无角色向后兼容；普通用户/匿名 `403/401`；非法角色 `400`；重名 `409`；双管理员时本人降权 `400`，角色/令牌不变；他人降权成功；最后一名他人管理员保护；并发变更不丢用户。
- [ ] 运行 `npm --prefix backend test -- --run tests/integration/admin-users.test.ts tests/integration/admin-role.test.ts`，确认本人降权和角色创建用例在旧实现失败。
- [ ] 把密码哈希、输入校验与角色业务集中到 account service；用 `UserStore.mutate` 做自比较及最后管理员检查、写入，路由只做认证、账号投影与错误映射。
- [ ] 审计记录只含操作者/目标 UUID、角色和错误分类；不记录密码。创建成功后再响应，无服务端返回前假更新 UI。
- [ ] 运行两项测试、全后端测试和类型检查，均通过；`npx biome check` 检查本任务文件。

### Task 3: 可恢复的建号表单与个人降权控件

**Files:** `frontend/src/components/admin/UserAdmin.tsx`、`frontend/src/services/auth.api.ts`、`frontend/src/App.tsx`、`frontend/src/components/admin/UserAdmin.test.tsx`。

**Interfaces:** `createUser(username: string, password: string, role?: Role): Promise<UserAccount>`；`UserAdmin` 接收 `currentUser: User`；App 将当前认证用户传入。

- [ ] 测试角色默认普通用户、可选管理员、请求字段、成功后列表及成功提示、密码清空、失败输入保留；在 create Promise 未决时按钮禁用，重复点击仅调用一次；创建失败后保留列表。
- [ ] 测试本人行降权禁用含说明，其他管理员按钮可操作；`401/403/400/409/500` 错误显示且不假成功。
- [ ] 实现角色选择、提交状态、角色属性、最新列表合并/刷新及“当前账号/不能将自己降为普通用户”文字；保持键盘和响应式表单；`UserAdmin.test` 覆盖选择原生 `select` 控件角色。
- [ ] `npm --prefix frontend test -- --run src/components/admin/UserAdmin.test.tsx src/App.test.tsx` 通过后跑前端全测和构建；仅本任务文件 biome。
- [ ] 用 Task 10 的浏览器场景验证真实 `201` 建号与新用户登录，勿把 Task 3 DOM 测试当作根因已修复。

### Task 4: 加密会话标题模型与原子合并

**Files:** `backend/src/domain/types.ts`、`backend/src/storage/conversation.store.ts`、`backend/src/api/routes.ts`、`backend/tests/unit/conversation-store.test.ts`、`backend/tests/integration/conversation-bootstrap.test.ts`。

**Interfaces:** 按 data-model 中 Conversation / ConversationSummary。`ConversationStore.update(id: string, mutator: (current: Conversation) => Conversation | null): Promise<Conversation | null>`；`listByUser` 带标题状态投影，不包含 userId。缺少字段读取成 `title=null/source=null/status=pending`。

- [ ] 写测试：旧密文不迁移仍可读、owner-only 摘要；新标题位于密文而不在 `index.json`；`update` 标题与独立消息 mutation 并发均保留；不存在会话返回空；无标题旧列表兼容。
- [ ] `npm --prefix backend test -- --run tests/unit/conversation-store.test.ts` 确认旧类型/保存方式下用例失败。
- [ ] 实现 conversation 更新队列、原子索引写入和 owner-scoped 摘要读取；调用 `update` 合并聊天消息而不是覆盖整个旧对象；禁止明文日志标题。
- [ ] 保留已有列表顺序、行程关联和跨用户读取拒绝；提供标题字段默认以兼容既有 fixtures。
- [ ] 运行会话存储、conversation bootstrap、isolation 及全后端测试 / typecheck / scoped biome。

### Task 5: Pi 标题生成器与外部 IO 韧性

**Files:** `backend/src/services/conversations/pi-title-generator.ts`、`backend/tests/unit/title-generator.test.ts`；直接复用现有 `backend/src/services/llm/models.ts` 的 `buildModels`，不修改该文件。

**Interfaces:** `PiTitleGenerator.generateTitle({messages, signal}): Promise<string>`；无任何旅行工具。提示要求输出一个主题短语，无引号、解释、Markdown；输出清理换行并限制 24 Unicode 码点。

- [ ] 写测试：有效主题；引号/换行/超长规范化；空白、`stopReason="length"|"toolUse"|"error"`、`errorMessage`、模型 rejects、超时和 `AbortSignal`；断言错误文本绝不作为返回值或日志消息。
- [ ] 模拟 fetch 验证上下文仅含标题指令和本人消息，配置 `timeoutMs: 8_000`、`maxRetries: 2`、`maxRetryDelayMs: 1_000`，检查 `429/5xx/network` 可重试且 4xx 不重试；短测试 fake timers，不等待真实网络。
- [ ] 使用 `models.completeSimple(model, {messages}, {signal, timeoutMs: 8_000, maxRetries: 2, maxRetryDelayMs: 1_000})`；成功后只取文本 block、按 stopReason 检查。日志只含固定类别和内部 ID，不打印 error.message。
- [ ] 避免引入工具、明文缓存或整段历史日志；返回值只给 title service，不写 Conversation。
- [ ] `npm --prefix backend test -- --run tests/unit/title-generator.test.ts tests/unit/http.test.ts`、typecheck 和 scoped biome 通过。

### Task 6: 标题任务生命周期、首次退出与模型失败

**Files:** `backend/src/services/conversations/title.service.ts`、`backend/src/api/routes.ts`、`backend/src/app.ts`、`backend/tests/unit/title-service.test.ts`、`backend/tests/integration/conversation-title.test.ts`。

**Interfaces:** `TitleService.requestTitle(userId: string, conversationId: string): Promise<{summary: ConversationSummary; status: 200 | 202}>`；`putTitle(userId, id, title): Promise<ConversationSummary>`；`isGenerating(id)` 合并列表投影。接收已有 `ConversationStore`、`TitleGenerator` 和每会话聊天协调句柄。

- [ ] 写状态机测试：空会话无调用 `200`；有内容未决 `202`；重复触发同任务/一次模型调用；正常完成 `ready auto`；非本人 `404`；失败 `failed`；重试后恢复；人工标题 `200` 且旧任务不能覆盖；自动标题再次触发不重写；服务重启不伪成功。
- [ ] 写聊天协调测试：在途轮次时等待后取已保存消息，不根据浏览器未保存片段生成；并发消息/标题不丢消息；中止超过 30 秒任务，并转 failed。
- [ ] 实现每会话 in-flight map 和显式等待既有聊天写入 Promise；调用 `update` 做条件提交，始终捕获后台错误只改状态，不可 unhandled rejection。
- [ ] 登记 `POST /:id/title`、`PUT /:id/title`，返回契约状态；通过 owner store 访问，绝不以生成服务跨 user 获取消息。人工标题 trim 后 1–60 Unicode 码点，空标题 `400`。
- [ ] 对接 Task 4 的 `ConversationStore.update`，并在既有消息路由维护同会话轮次完成的 Promise 供本服务等待；不使用 App 状态协调后端数据；在任务完成后 debug 日志只标 `conversation id/status`，不记标题。
- [ ] 跑 `npm --prefix backend test -- --run tests/unit/title-service.test.ts tests/integration/conversation-title.test.ts tests/integration/isolation.test.ts`，全后端/typecheck/scoped biome。

### Task 7: 会话列表 API 与用户在途状态

**Files:** `frontend/src/types.ts`、`frontend/src/services/api.ts`、`frontend/src/components/conversations/SessionList.tsx`、`frontend/src/components/conversations/SessionList.test.tsx`、`frontend/src/views/ChatView.tsx`。

**Interfaces:** `requestConversationTitle(id, {keepalive?}): Promise<ConversationSummary>`；`renameConversation(id, title)`；`retryConversationTitle(id)`；SessionList 接收 `onRetryTitle` / `onRename`，显示 title/status 与重试/编辑入口，不自行发请求。

- [ ] 写失败测试：无标题字段兼容日期；自动标题及完整 accessible label；失败条目可打开并可重试；生成中条目显示且不会重复发送；长标题由 CSS 截断但 accessible 名称完整。
- [ ] 实现共享错误解析与 `POST` / `PUT` / 列表新字段，保留已有 SSE 参数与中断 signal；不接受 202 为最终 ready 状态。
- [ ] 把原 `SessionList.tsx` 的职责迁移到 conversations 目录并提供兼容 re-export（避免大范围改动），从 Sidebar 注入动作，不给新 UI 做隐式网络。
- [ ] 在 ChatView 中将标题轮询管理集中：仅 `generating` 时每 1 秒刷新，最多 35 秒；卸载/用户变更清理 timer；新 title 更新 App 的单一 conversations 状态，未被操作会话保留。
- [ ] 跑前端目标/全测试、build 和 scoped biome。

### Task 8: 切换、新会话和登出只触发一次

**Files:** `frontend/src/views/ChatView.tsx`、`frontend/src/auth.tsx`、`frontend/src/App.tsx`、`frontend/src/views/ChatView.test.tsx`、`frontend/src/App.test.tsx`。

**Interfaces:** `ChatViewHandle.leaveConversation(options?: {keepalive?: boolean}): Promise<void>` 在离开前发命令，但可等待仅到 HTTP 接受，不等模型；`ChatViewState` 暴露当前 ID/状态。App 的 `navigate`/`openConversation`/`newConversation` 与 `handleLogout` 共用该入口，随后由认证状态和 App 用户变化清理旧会话。

- [ ] 写测试：未决 title Promise 下 open/new/navigate 不阻塞，当前空的/未生成会话只发一次；ready auto、ready manual 不调用；正在 generating 复用；失败列表入口可重试。刷新单纯不触发。
- [ ] 用 deferred API mock 验证在途聊天导航策略（不清空 unconfirmed stream；已选定其他会话后由后端确保旧轮次存入正确会话），不得把消息绑定到新 ID。
- [ ] 实现统一 leave 路径和 `fetch(..., {keepalive:true})` 同源鉴权发令。登出依次等待最多本请求接受，再调用既有 logout、清理 conversations/conversationId/timers；标题未决不等待。记录/处理失败，不能让登出失败，也不在登出后泄露标题到下个用户 state。
- [ ] `navigator.sendBeacon` 只有在能携带安全鉴权且同源时选，否则必须 `authFetch` keepalive；不用无鉴权公开 URL。
- [ ] 测试登出后 user B 登录列表无 A 标题/选中态；实际后端无标题任务可用时也不阻断导航。跑前端全测/build/scoped biome。

### Task 9: 可保存偏好的桌面紧凑边栏

**Files:** `frontend/src/components/nav/sidebar-preference.ts`、`frontend/src/components/nav/Sidebar.tsx`、`frontend/src/App.tsx`、`frontend/src/components/nav/sidebar-preference.test.ts`、`frontend/src/components/nav/Sidebar.test.tsx`。

**Interfaces:** `readSidebarCollapsed(userId: string): boolean`；`writeSidebarCollapsed(userId: string, collapsed: boolean): void`；`Sidebar` 接收 `user: User`，所有 Props 会话操作保持与 App/ChatView 契约。

- [ ] 写偏好失败测试：每用户键独立、缺省/非法值 false、storage 抛错不崩溃、切换用户不串状态。
- [ ] 写 UI 失败测试：展开/收起按钮 + aria、正常 refs、收起时 accessible 主导航/新会话/改密/管理员/主题/登出/当前会话均存在；键盘焦点移动；刷新 preserve；标题为 tooltip。
- [ ] 使用现有 lucide 的 PanelLeftClose/Open、MessageCircle、Map、SquarePen、UserRoundCog、KeyRound、LogOut 等。展开 `w-[260px]`、收起 `md:w-[72px]`，菜单垂直而非横向挤压；移动端仍 `w-[260px] max-w-[85vw]`。
- [ ] 保留 drawer overlay 与 mobile 关闭行为；clear `translate-x` 与 width 规则冲突；紧凑长列表滚动、焦点不出屏、`title` 提示、aria-current。
- [ ] 点击控件使对应新控件获得 focus，存储失败不阻断视觉状态；无 inline 新增脚本或第三方全局状态。
- [ ] 运行前端目标/全测/build/scoped biome。

### Task 10: 端到端验证、范围与治理复核

**Files:** `specs/005-sidebar-admin-improvements/quickstart.md`（只更新实测结果）、必要的 `backend/tests` / `frontend/src` 边界回归；可将一次性 Playwright 检查保存到 `.specify/`（通常被仓库忽略），不新增产品运行依赖。

**Interfaces:** 使用既有 `buildApp`、Dev server 和 `quickstart` 临时 DATA_DIR；测试账号一律专用。

- [ ] 按 TDD 任务覆盖增量补全边界回归：自动/人工标题覆盖、多请求抛出、用户名重复、长列表、空消息、非本人、timer 清理和所有 side effects。
- [ ] 执行 `npm run backend:typecheck && npm run backend:test && npm run frontend:test && npm run frontend:build`，汇报实际 test count。
- [ ] `npx biome check` 传本特性全部改动文件；全仓 lint 的 87 既有问题另列，不声称全仓 lint 通过。
- [ ] 用临时数据目录运行后端/前端，Playwright 检查浏览器建号、新用户登录、双管理员自降、离开生成、登出、紧凑导航、375px 及键盘。关闭服务，不触碰生产数据。
- [ ] **需用户明确批准**才进行真实 DeepSeek 调用；SC-003 20 会话/SC-004 90% 辨识度的实测或“未执行真实模型验收”必须写出，不以假模型证明。
- [ ] 对照 spec FR-001–020、宪法 I–V 逐项自检；若多进程部署出现，记录本地文件仓库限制而非伪装支持。
- [ ] 按 verification-before-completion 读取实际输出；不在没有输出证据时宣告实现完成。
