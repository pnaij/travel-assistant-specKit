# 快速验证指南：用户账号与会话隔离

本文件描述端到端可运行的验收场景，供实现后核对功能是否达标。契约细节见 [contracts/api.md](./contracts/api.md)，实体与字段见 [data-model.md](../data-model.md)。

## 前置条件

- Node ≥ 22.19；在仓库根目录安装依赖：后端 `npm --prefix backend install`、前端 `npm --prefix frontend install`。
- 生成加密密钥（宪法 Ⅳ）：`openssl rand -base64 32`，写入环境变量 `TRAVEL_ENCRYPTION_KEY`。
- 配置管理员引导：`ADMIN_USERNAME=<管理员名>`、`ADMIN_PASSWORD=<初始密码>`（首次启动时创建首位管理员）。
- 后端：`npm run backend:dev`（默认 `http://127.0.0.1:3000/api`）；前端：`npm run frontend:dev`。

## 自动化验证

```bash
npm run backend:typecheck   # TypeScript 严格类型通过
npm run backend:test        # 单元 + 集成（认证/权限/隔离/加密落盘）
npm run frontend:test       # 前端组件测试（登录态/会话列表/管理员入口）
npm run lint                # biome 校验
```

## 手工验收脚本

以下用 `curl` 演示核心链路（`$T`/`$A` 分别代表普通用户与管理员令牌）。

1. **首位管理员引导登录**：用 `ADMIN_USERNAME`/`ADMIN_PASSWORD` 调用 `POST /api/auth/login`，应返回令牌与 `role: "admin"`。

2. **管理员建号**：管理员 `POST /api/users` 创建用户 alice（初始密码），`GET /api/users` 应可见 alice 且不含密码字段；重复创建同名返回 `409 CONFLICT`。

3. **用户登录**：alice 以初始密码 `POST /api/auth/login` 成功取得 `$T`；错误密码返回 `401` 且提示不区分用户名/密码哪个错。

4. **生成并继续会话**：alice 携带 `Authorization: Bearer $T` 调 `POST /api/conversations` 建会话，随后 `POST /conversations/:id/messages`（SSE）输入「去北京玩 3 天，预算 3000」，观察 `token→itinerary→done` 事件流；`GET /conversations` 与 `GET /itineraries` 应能列出该会话与行程。

5. **跨用户隔离（关键）**：管理员 `POST /api/users` 再建用户 bob 并登录取得 `$B`。用 bob 的令牌访问 alice 的 `GET /api/conversations/:aliceId/messages`、`GET /api/itineraries/:aliceItineraryId`，应全部返回 `404`；bob 的 `GET /conversations` 为空列表。

6. **会话跨登录持久化**：alice 登出（`POST /api/auth/logout`）再重新登录，`GET /conversations` 仍能列出自己的会话，`GET /conversations/:id/messages` 仍返回历史消息（说明历史已加密落盘并跨登录可续）。

7. **修改密码**：alice 调 `POST /api/auth/change-password`（正确当前密码 + 新密码），成功后旧密码登录 `401`、新密码登录成功；改密后本人全部旧令牌立即失效。

8. **权限变更**：管理员 `PATCH /api/users/:aliceId/role` 将 alice 升为 `admin`，alice 调用 `GET /api/users` 应成功；再降回 `user` 后调用应返回 `403`。尝试把最后一名管理员降级应被拒绝。

9. **越权与未登录**：不带令牌调用任何 `/conversations*`、`/itineraries*` 返回 `401`。

## 期望结果

- 上述 1–9 全部按预期通过；未出现任何明文用户名/密码/会话正文写入日志文件或数据目录（检查数据目录仅含 `.enc` 密文与最小明文索引 `index.json`）。
- 后端 `backend:test` 集成测试覆盖「登录 → 隔离 → 越权拒绝」与「改密后旧令牌失效」两条主链。