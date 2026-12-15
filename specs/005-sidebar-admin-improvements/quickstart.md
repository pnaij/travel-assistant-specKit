# Quickstart: 会话标题、账号保护与侧栏

## 前置

- Node ≥ 22.19；根目录、`backend/`、`frontend/` 已安装依赖。
- 后端 `TRAVEL_ENCRYPTION_KEY`、`DEEPSEEK_API_KEY` 等环境变量齐备。
- 为手工测试使用**新的临时** `DATA_DIR` 和 `ADMIN_USERNAME` / `ADMIN_PASSWORD`，不要使用真实用户数据。例如：

```bash
export DATA_DIR="$(mktemp -d /tmp/travel-assistant-005.XXXXXX)"
export ADMIN_USERNAME=qa-admin
export ADMIN_PASSWORD='replace-with-a-test-only-password'
export PORT=3000 HOST=127.0.0.1
npm run backend:dev
# 另一个终端
npm run frontend:dev
```

## 自动验证

```bash
npm run backend:typecheck
npm run backend:test
npm run frontend:test
npm run frontend:build
npx biome check <本计划改动的全部源文件和测试文件>
```

后端包含用户并发创建、两个管理员时自降被拒、标题规范化、外部请求超时与重试、旧数据兼容、重复生成、人工优先、跨用户隔离和消息不被标题覆盖；前端包含表单错误、提交中、两种边栏形态、不同用户偏好、首次离开、失败重试及键盘可达性。

基线说明：2026-12-14 在未修改业务代码时后端 57 项、前端 56 项测试通过，类型检查/构建通过；全仓 lint 有 87 个既有错误，因此上述 Biome 检查限定本次变更文件，不把历史问题算作新增失败。

## 浏览器场景

1. **管理员建号**：管理员登录 → 用户管理 → 分别创建默认普通用户和管理员。均显示成功及新增列表项，退出后凭相应初始密码登录成功，角色和会话隔离正确。无效用户名/短密码、重复用户名有明确反馈，不能出现假成功。
2. **本人降权保护**：系统有第二个管理员时，本人仍看到当前账号与禁用降权说明；直接用已登录令牌向 `PATCH /api/users/<本人-id>/role` 提交 `{"role":"user"}` 返回 `400`，随后 `GET /api/users` 仍可访问，账号角色不变。对其他管理员的合法降权成功。
3. **新会话首次离开**：创建一个消息主题明确的会话，完成一轮后点击另一会话。离开不被阻塞；摘要完成后无需整页刷新主题标题显示，且不只是一串日期。重新登录标题仍在；人工命名后再离开不重写。
4. **登出触发**：新建另一会话完成对话后登出，等后台任务再重新登录，标题已保存。不要把本地测试的模型不可用情况误报为完成：若失败，应显示待生成状态和重试入口，原对话能打开。
5. **空会话/失败/重复**：空会话离开但不生成虚构标题。暂时使生成器或测试模型失败后选择离开，列表保留日期；恢复服务点重试，只得到一个结果。连续点击新建/其他会话不会多到重复调用标题接口或产生覆盖。
6. **侧栏桌面**：1280px 视口展开/收起，宽度分别约 260px / 72px；紧凑状态仍能用键盘访问当前会话、新会话、聊天、行程、管理、改密、主题和登出。切换视图、刷新保持当前用户状态。
7. **窄屏与内容**：375px 视口操作抽屉，选中后关闭，主内容、聊天、管理表单和会话列表不重叠、不产生横向溢出。长标题与超过一屏会话列表不挤压底部账户操作。
8. **隐私**：确认 `DATA_DIR/conversations/index.json` 没有标题、目的地或消息；错误日志不含密码、模型正文或标题。以用户 B 请求用户 A 的会话、标题与重试均为 `404`，用户 B 列表看不到 A 的标题。

## 模型验证

单元及集成使用注入的生成器，不调用实际收费服务。一次真实 DeepSeek 冒烟测试需要得到用户批准并只发送测试对话；当前规划阶段没有发起任何真实模型生成调用或费用。SC-003 的 20 个主题、SC-004 的标题辨识度为发布验收样本，不把模拟模型的通过等同于真实模型质量通过。

## 完成判据

以上自动测试及构建通过、浏览器主路径通过、标题/用户/界面偏好隔离成立，才可宣告实现完成。若部署环境仍出现建号失败，记录错误提示、请求状态和服务端错误分类，不得把本机未复现等同于用户环境已修复。


## 2026-12-15 T011 MVP 门禁实测

本记录只覆盖 T009–T011（US1 建号表单）；T012–T014 自降保护尚未进入本批。

```bash
npm --prefix backend test -- --run tests/unit/user-store.test.ts tests/unit/account-service.test.ts tests/integration/admin-users.test.ts tests/integration/auth.test.ts
# 4 个测试文件、59 项通过

npm --prefix frontend test -- --run src/components/admin/UserAdmin.test.tsx src/App.test.tsx
# 2 个测试文件、20 项通过（UserAdmin 9、App 11）

npm --prefix backend run typecheck && npm --prefix frontend run build
# 后端 tsc --noEmit 通过；前端 tsc --noEmit + vite build 通过（2505 modules）

npm --prefix frontend test
# 全量 12 个测试文件、65 项通过（基线 56 + 新增 9）

npx biome check <T003、T005–T010 涉及的 13 个源/测试文件>
# Checked 13 files. No fixes applied.
```

TDD 证据：先建 `frontend/src/components/admin/UserAdmin.test.tsx`，旧实现下 9/9 失败，原因分别为缺少“新用户角色”选择（2 项）、缺少“创建中…”提交态（1 项）、`createUser` 未携带角色实参（5 项）以及成功响应未进入列表（1 项）；最小实现后同文件 9/9 通过。测试无 act/stderr 告警。

限制说明：角色请求 body 在前端测试中以 `createUser` 实参断言（该模块被 mock），HTTP JSON 中的角色由 T006 后端集成测试覆盖；原生 select 的键盘选择依赖真实浏览器，jsdom 以 change 事件模拟，仍需按“浏览器场景 1”人工复核。

## 2026-12-15 T015 US1/US2 联用实测（自降保护）

本记录覆盖 T012–T015（US2 管理员自降保护）与 US1 建号回归；不代替 T035/T036/T037，也不代表浏览器场景 2 已执行。

### TDD 红绿证据

```bash
npm --prefix backend test -- --run tests/unit/account-service.test.ts tests/integration/admin-self-demotion.test.ts
# RED（旧路由）：2 个文件、12 失败 / 29 通过
#   - 旧 PATCH 在存在两名管理员时返回 200，未阻止本人降权
#   - 单管理员自降返回“不能撤销最后一名管理员。”而非本人降权说明
#   - 自降拒绝没有可诊断审计
npm --prefix frontend test -- --run src/components/admin/UserAdmin.test.tsx
# RED（旧组件）：2 失败 / 11 通过
#   - 本人行缺少“当前账号”与禁用/说明
#   - 建号后较早发出的列表刷新会覆盖新行
```

最小实现后同一组测试转绿；后端 `AccountService.setRole` 在同一个 `UserStore.mutate` 内按 `User.id` 判断本人、重新读取操作者角色并检查最后管理员，成功后吊销目标令牌，失败路径不吊销。前端按 `currentUser.id` 标记本人、禁用本人降权并用可见文本 + `aria-describedby` 说明原因；禁用按钮只作界面约束，直接 HTTP 拒绝由后端测试证明。

### 自动验证结果

```bash
npm --prefix backend test -- --run tests/integration/admin-users.test.ts tests/integration/admin-self-demotion.test.ts tests/integration/admin-role.test.ts tests/integration/auth.test.ts
# 4 个文件、34 项通过

npm --prefix frontend test -- --run src/components/admin/UserAdmin.test.tsx src/App.test.tsx
# 2 个文件、24 项通过（UserAdmin 13、App 11）

npm --prefix backend test
# 21 个文件、123 项通过

npm --prefix frontend test
# 12 个文件、69 项通过（原基线 65 + 新增 4）

npm --prefix backend run typecheck
# tsc --noEmit 通过

npm --prefix frontend run build
# tsc --noEmit + vite build 通过（2505 modules）

npx biome check backend/src/services/users/account.service.ts backend/src/api/users.routes.ts backend/src/app.ts backend/tests/unit/account-service.test.ts backend/tests/integration/admin-self-demotion.test.ts frontend/src/components/admin/UserAdmin.tsx frontend/src/components/admin/UserAdmin.test.tsx
# Checked 7 files. No fixes applied.
```

### FR-005–FR-008 覆盖对照

- FR-005：两名管理员时本人直接 `PATCH /api/users/<本人-id>/role {"role":"user"}` 返回 400，角色与其他账号不变；本人令牌仍可访问 `/api/me` 与 `/api/users`。
- FR-006：本人行显示“当前账号”、降权按钮禁用并附“不能将自己降为普通用户”；同一限制在服务端原子执行，界面禁用不是唯一保护。
- FR-007：管理员降级另一名管理员成功并吊销其令牌；普通用户对自己或他人的角色请求均 403；最后管理员自降/撤销仍受保护。
- FR-008：自降拒绝与成功变更只记录操作者/目标 UUID、角色与分类（`self-demotion` 等），不记录用户名、密码或散列；响应继续使用脱敏账号视图。

### 未执行项与限制

- 浏览器场景 2（真实点击与直接 HTTP 手测）本次未执行；以集成测试中的真实 Express/supertest HTTP 边界作为直接请求证据。
- T035/T036/T037 未执行：未启动真实应用/浏览器，也未调用真实 DeepSeek 模型或产生外部费用。
- 并发不变式在服务层用同一 `UserStore.mutate` 的确定性并发测试覆盖；未在 HTTP 层并发请求，因为令牌吊销与中间件时序会引入非确定性，不能作为可靠断言。
- Biome 仅检查本阶段 7 个变更文件；仓库既有 lint 问题不在本阶段范围。

## 2026-12-15 T029/T036 会话标题与侧边栏自动验证

本批覆盖 T016–T034。标题生成使用注入的假生成器，不调用收费模型。

```bash
npm run backend:typecheck
# tsc --noEmit 通过

npm run backend:test
# 25 个测试文件、169 项通过

npm run frontend:test
# 14 个测试文件、80 项通过

npm run frontend:build
# tsc --noEmit + vite build 通过

npx biome check <本批 24 个变更文件>
# Checked 24 files. No fixes applied.
```

后端新增/扩展覆盖：标题旧密文兼容、owner-only 摘要、索引不含标题、串行 update、标题生成器输出清洗/超时/重试、TitleService 状态机、HTTP `POST|PUT /conversations/:id/title`、生成中投影、人工标题优先、聊天消息与标题原子合并、其他用户 `404`。

前端新增/扩展覆盖：`ConversationSummary` 标题字段、标题 API `POST/PUT` 与 keepalive、会话列表标题/生成中/失败重试/重命名、ChatView 首次离开与 ready/manual 防重发、App 登出 keepalive 发令、侧边栏按用户偏好展开/收起。

隐私说明：明文会话索引继续只写内部 UUID、行程关联和时间戳，标题只从密文会话对象投影；本批测试覆盖索引不写入标题或消息正文。

未执行项：

- T035 浏览器场景与 375px/键盘的真实 Playwright 手测未执行。
- T037 真实 DeepSeek 冒烟与 20 主题 / 90% 辨识度评估未执行，需用户明确批准费用并提供测试语料后另行验证。本批不将假生成器结果当作真实模型质量结论。
