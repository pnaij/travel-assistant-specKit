# HTTP API Contract

所有路径前缀 `/api`；请求/响应使用 JSON，除了既有消息流。成功及失败响应不包含密码散列或模型原始响应。鉴权失败 `401`，非管理员管理操作 `403`，无权限访问的会话统一 `404`，输入错误 `400`，用户名重复 `409`，未预期错误 `500`。

错误沿用既有 `{"error":{"code":"MACHINE_CODE","message":"人类可读且不泄露敏感信息的提示"}}`；`code` 为稳定机器可读分类。

## POST `/users`

**权限**：管理员。

```json
{ "username": "new.user", "password": "至少8位", "role": "user" }
```

`role` 缺省为 `"user"`，否则必须精确为 `"user"` 或 `"admin"`。用户名及密码沿用既有校验。`201`：

```json
{ "id": "uuid", "username": "new.user", "role": "user", "createdAt": "ISO", "updatedAt": "ISO" }
```

后续 `GET /users` 必须含该记录，且新凭据可以登录。同一用户名不能重复创建；前端防止未提交完成的重复点击，不承诺跨请求幂等键。

## PATCH `/users/:id/role`

**权限**：管理员。Body `{ "role": "user" }` 或 `{ "role": "admin" }`。

- 目标 ID 等于当前认证用户且 `role="user"`：`400`“不能将自己降为普通用户。”，用户不变、当前令牌仍有效。
- 目标其他账号：按原有最后管理员保护与令牌撤销规则；成功 `200` 返回账号视图。
- 并发角色变更不能丢失其他账号，亦不允许最终没有管理员。

## GET `/conversations`

**权限**：任何登录用户，只返回本人会话。

```json
{ "conversations": [{
  "id": "uuid", "itineraryId": null, "createdAt": "ISO", "updatedAt": "ISO",
  "title": "北京三日亲子游", "titleSource": "auto", "titleStatus": "ready"
}] }
```

`titleStatus` 可能为 `pending | generating | ready | failed`。`title` 无值使用创建日期。`itineraryId` 不增加目的地或正文等敏感信息。他人会话不可枚举。

## POST `/conversations/:id/title`

**权限**：会话本人。无请求体。

- 有消息且当前为 `pending` / `failed`：`202`，`{"summary": ConversationSummary}`，启动或复用一个后台任务；该响应不等待模型完成。
- 同时已有任务：`202`，不得重复调用模型。
- 已成功生成或人工命名：`200` 返回当前摘要，不覆盖或新建任务。
- 空消息：`200` 返回 `pending`，不调用模型。
- 会话不存在/非本人：`404`。
- 快速重复失败重试不得让较早返回的结果覆盖较新的人工标题。

客户端接着刷新列表。存在 `generating` 时每 1 秒刷新，最大等待 35 秒；届时仍不能完成则停止轮询并展示最近一次状态/可重试入口，不无限产生请求。登出只等待本命令被接受，不等待后台完成或轮询。

当既有聊天轮次还在生成时，接受标题任务的服务端会等待该轮内部收敛再读取快照，调用者永远不需等待它。若轮次随后失败且无有效已保存消息，标题任务转为失败或保持 pending，不能总结浏览器中未保存的片段。

## PUT `/conversations/:id/title`

**权限**：会话本人。Body `{ "title": "我的云南行程" }`。

去除首尾空白后需 1–60 个 Unicode 码点。成功 `200` 返回 `ready + manual` 摘要。此显式操作优先于一切自动生成结果；空标题返回 `400`，不清空已有名称。

## 既有会话消息端点

`POST /conversations/:id/messages` 的 SSE 语义不变。内部持久化改为按 ID 原子合并最新消息、行程，同时保留最新标题。开启标题任务不影响既有发送、打断、消息恢复到登录其他账号的隔离规则。页面前台导航不等待标题命令完成。
