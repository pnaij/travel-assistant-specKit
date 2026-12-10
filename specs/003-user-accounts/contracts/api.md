# API 契约：用户账号与会话隔离

所有端点位于 `/api` 前缀下。除 `/auth/login` 外，其余端点要求请求头携带 `Authorization: Bearer <token>`。错误响应用既有统一形状 `{ "error": { "code": string, "message": string } }`，新增错误码：`UNAUTHORIZED`（401，未登录/令牌失效）、`FORBIDDEN`（403、权限不足）、`CONFLICT`（409，用户名已存在）、`VALIDATION_ERROR`（400，参数非法）。越权访问他人资源统一返回 `404 NOT_FOUND`（不泄露资源存在性）。

## 认证

### POST /auth/login

- 请求：`{ "username": string, "password": string }`
- 成功 200：`{ "token": string, "user": { "id": string, "username": string, "role": "admin" | "user" } }`
- 失败：`401 UNAUTHORIZED`（凭据错误，通用提示，不区分「用户名不存在/密码错误」）；`400 VALIDATION_ERROR`（字段缺失/空）。

### POST /auth/logout（需登录）

- 成功：`204 No Content`，吊销当前令牌。

### POST /auth/change-password（需登录）

- 请求：`{ "currentPassword": string, "newPassword": string }`
- 成功：`204 No Content`，旧密码即时失效、吊销本人全部令牌（含当前，客户端需重新登录）。
- 失败：`401 UNAUTHORIZED`（当前密码错误）；`400 VALIDATION_ERROR`（新密码不合要求）。

### GET /me（需登录）

- 成功 200：`{ "id": string, "username": string, "role": "admin" | "user" }`

## 用户管理（仅管理员）

### POST /users

- 请求：`{ "username": string, "password": string }`（初始密码）
- 成功 201：`{ "id": string, "username": string, "role": "user", "createdAt": string }`
- 失败：`403 FORBIDDEN`（非管理员）；`409 CONFLICT`（用户名已存在）；`400 VALIDATION_ERROR`。

### GET /users

- 成功 200：`{ "users": [{ "id", "username", "role", "createdAt", "updatedAt" }] }`（不含任何密码字段）。

### PATCH /users/:id/role

- 请求：`{ "role": "admin" | "user" }`
- 成功 200：更新后的用户视图。
- 失败：`404`；`403`；`400`（尝试撤销最后一名管理员）。

### POST /users/:id/reset-password

- 请求：`{ "newPassword": string }`
- 成功：`204 No Content`，该用户全部令牌吊销。

## 会话（需登录，按归属隔离）

### GET /conversations

- 成功 200：`{ "conversations": [{ "id", "itineraryId": string | null, "createdAt", "updatedAt" }] }`（仅本人）。

### POST /conversations

- 请求：`{ ...tripSeed? }`（沿用现有可选首参，如 destination/days/budget；继续旧会话时可带 `itineraryId`）
- 成功 201：`{ "conversationId": string }`（新会话归属当前用户）。
- 失败：`401`；`404`（携带的 `itineraryId` 不存在或不属于本人）。

### POST /conversations/:id/messages（SSE）

- 请求：`{ "text": string }`
- 响应：SSE 流，事件 `token` / `itinerary` / `done` / `error`（与现状一致）。
- 失败：`404`（会话不存在或不属于本人）；`400`（text 为空）。

### GET /conversations/:id/messages

- 成功 200：`{ "messages": [{ "role": "user" | "assistant", "text": string, "ts": string }] }`（脱敏投影，与现状一致，跨重启仍可读）。
- 失败：`404`（不存在或不属于本人）。

## 行程（需登录，按归属隔离）

以下端点行为与现状一致，仅在归属上增加过滤（列/取/删/导出均按当前用户的 `userId`）：

- `GET /itineraries` → `{ "itineraries": ItineraryIndexEntry[] }`（仅本人）
- `GET /itineraries/:id` → `{ "itinerary": Itinerary }`（404 若不存在或不属于本人）
- `GET /itineraries/:id/export` → JSON 附件（404 同上）
- `DELETE /itineraries/:id` → `204`（404 同上）