# Implementation Plan: 用户账号与会话隔离

**Branch**: `003-user-accounts` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-user-accounts/spec.md`

## Summary

为本项目（Pi 底座的旅行助手，Express 后端 + React 前端）增加多用户账号能力：管理员手工创建账号（用户名 + 初始密码）、用户密码登录并修改自己的密码、管理员/普通用户两级角色、会话与行程按用户归属并跨登录持久化隔离。技术方案采用内置 `node:crypto` 的 scrypt 做不可逆密码哈希、不透明 Bearer 令牌的会话、把用户与会话历史加密落盘，并在既有 EncryptedStore 之上扩展归属字段与访问校验。完整论证见 [research.md](./research.md)。

## Technical Context

**Language/Version**: TypeScript（后端 strict，`node_modules` 内 `typescript` 7.0；前端 5.6）；Node ≥ 22.19；ESM。

**Primary Dependencies**: Express 5（REST + SSE）、Pi（`@earendil-works/pi-agent-core` / `pi-ai` / `pi-schema`）、zod；前端 React 18 + Vite + Tailwind + shadcn/ui。认证复用 Node 内置 `node:crypto`（scrypt、timingSafeEqual、randomBytes），**不新增第三方依赖**。

**Storage**: 文件系统 JSON，沿用现有 `EncryptedStore`（AES-256-GCM，密钥来自 `TRAVEL_ENCRYPTION_KEY`）。用户账号存于新增的加密用户仓库；会话历史加密落盘；认证会话令牌存于服务端内存 Map（重启失效，需重新登录，属可接受简化——见 research.md）。

**Testing**: 后端 `vitest` + `supertest`（单元 + 集成）；前端 `vitest` + Testing Library。新增认证/授权/隔离的单元与集成测试。

**Target Platform**: Linux/macOS 自托管服务（Node 进程），浏览器 SPA。

**Project Type**: web-service（REST + SSE 后端）＋ 单体 SPA 前端。

**Performance Goals**: 自托管小规模实例；建号/登录/改密在 3 秒内返回（scrypt 交互参数 ~100ms 内）。

**Constraints**: 遵守项目宪法——Ⅳ 隐私数据加密落盘且日志不落明文（用户名/会话/行程加密，密码仅不可逆哈希）；Ⅱ 全 TypeScript 严格类型；Ⅲ 新增外部 IO 需超时+重试（本功能无新增外部网络依赖）。不破坏既有行程生成/调整行为。

**Scale/Scope**: 单实例、数十量级用户；会话消息量小（文件粒度加密可行）。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 检查 | 结论 |
|------|------|------|
| I. Pi 底座优先 | 认证/授权层属 Pi 运行时之外的「承载域」，不复制 Agent 循环；仍复用 Pi Agent 驱动会话与工具 | PASS |
| II. TypeScript 贯穿 | 新增服务端代码全部 TS + strict，复用 `@earendil-works/*` 类型 | PASS |
| III. 外部 IO 韧性 | 本功能无新增外部网络调用（密码哈希用本地 crypto）；既有行程外部调用不受影响 | PASS |
| IV. 隐私数据不落明文 | 用户名/会话历史/行程加密落盘；密码仅 scrypt 哈希；日志不输出用户名、密码、会话正文 | PASS |
| V. 可验证性 | 为登录/改密/权限/隔离/加密落盘补齐单元+集成测试 | PASS |

无违规项，Complexity Tracking 无需填写。

## Project Structure

### Documentation (this feature)

```text
specs/003-user-accounts/
├── plan.md              # 本文件
├── research.md          # Phase 0 输出（技术选型决策）
├── data-model.md        # Phase 1 输出（实体与状态）
├── quickstart.md        # Phase 1 输出（端到端验证指南）
├── contracts/           # Phase 1 输出（API 契约）
│   └── api.md
└── tasks.md             # Phase 2 输出（由 /speckit-tasks 生成，不在本命令范围）
```

### Source Code (repository root)

```text
backend/
├── src/
│   ├── domain/types.ts            # 扩展：User / Role / Conversation（归属字段）
│   ├── services/
│   │   ├── crypto/password.ts     # 新增：scrypt 哈希 + 常量时间比较
│   │   ├── auth/auth.service.ts   # 新增：登录/登出/改密/会话令牌
│   │   ├── auth/user.store.ts     # 新增：加密用户仓库（建号/查询/改角色/改密）
│   │   └── itinerary/itinerary.service.ts  # 改：list/get/remove 增加 owner 过滤
│   ├── storage/encrypted-store.ts # 改：行程索引增加 ownerId；会话历史加密落盘
│   ├── api/
│   │   ├── routes.ts              # 改：owner 校验 + 会话持久化
│   │   ├── auth.middleware.ts     # 新增：requireAuth / requireAdmin
│   │   ├── auth.routes.ts         # 新增：/auth/login /logout /change-password /me
│   │   ├── users.routes.ts        # 新增：管理员 /users 管理
│   │   └── errors.ts              # 改：新增 UNAUTHORIZED / FORBIDDEN / CONFLICT 错误码
│   └── app.ts                     # 改：装配 auth/user 依赖并挂载路由
└── tests/
    ├── unit/auth.test.ts          # 密码哈希/令牌/权限判定
    ├── unit/user-store.test.ts    # 加密建号/查重/角色变更/改密
    └── integration/auth-and-isolation.test.ts  # 登录→隔离→越权拒绝

frontend/
├── src/
│   ├── components/
│   │   ├── auth/Login.tsx         # 新增：登录表单
│   │   ├── auth/ChangePassword.tsx# 新增：修改密码
│   │   ├── admin/UserAdmin.tsx    # 新增：管理员建号 / 角色 / 重置密码
│   │   └── SessionList.tsx        # 新增：本人会话列表（继续 / 新建）
│   ├── services/
│   │   ├── api.ts                 # 改：所有请求带 Bearer 令牌 + 401 处理
│   │   └── auth.api.ts            # 新增：登录/登出/改密/用户管理调用
│   ├── App.tsx                    # 改：未登录→登录页；登录后→聊天；管理员入口
│   └── auth.tsx                   # 新增：用户态上下文（token/user 持有）
└── tests/                          # 新增组件测试（登录态/会话列表/管理员入口）
```

**Structure Decision**: 采用「Web 应用」结构（Option 2）：`backend/`（Express + Pi，新增 `auth`/`users` 路由与 `auth`/`user` 服务）＋ `frontend/`（React SPA，新增登录、改密、管理员与会话列表组件）。认证为横切层，落在后端 `services/auth` 与 `api` 中间件；前端以 `auth.tsx` 持有登录态并统一在 `api.ts` 注入令牌。