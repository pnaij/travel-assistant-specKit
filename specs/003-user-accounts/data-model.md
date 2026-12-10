# 数据模型：用户账号与会话隔离

本文件描述本功能引入与变更的实体、字段、约束与状态转换。字段名仅作契约说明，不含实现细节。

## 实体

### 用户 (User)

| 字段 | 类型 | 说明 / 约束 |
|------|------|-------------|
| id | string (UUID) | 不可变主键，内部标识 |
| username | string | 唯一；规范化后比较（去首尾空白、统一大小写） |
| passwordHash | string | scrypt 哈希（含盐与参数），不可逆；绝不明文 |
| role | `"admin" \| "user"` | 两级角色，默认 `"user"` |
| createdAt / updatedAt | string (ISO) | 时间戳 |

约束与规则：

- 用户名唯一：重复创建被拒绝；空/超长/非法字符被拒绝。
- 初始密码由管理员设定；登录态下用户可修改自己的密码，旧密码校验通过后新密码生效并吊销该用户全部登录态。
- 角色变更即时生效：`user → admin` 或 `admin → user`；拒绝撤销最后一名管理员。

### 会话令牌 (SessionToken)（内存，不落盘）

| 字段 | 类型 | 说明 |
|------|------|------|
| token | string | 随机不透明值（32 字节 base64），Bearer 凭证 |
| userId | string (UUID) | 归属用户 |
| expiresAt | number/ISO | 过期时间；过期即失效 |

规则：登出删除该令牌；改密/重置密码/撤销管理员时吊销该用户全部令牌。

### 会话 (Conversation)（新增加密落盘）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | string (UUID) | 会话主键 |
| userId | string (UUID) | 归属用户；仅归属用户可访问 |
| itineraryId | string (UUID) \| null | 关联的持久化行程 |
| messages | Message[] | `{ role: "user" \| "assistant", text, ts }`，正文加密 |
| createdAt / updatedAt | string (ISO) | 时间戳 |

规则：会话列表仅返回本人会话；读取/继续会话消息按 `userId` 校验。

### 行程 (Itinerary)（变更：增加归属）

| 字段 | 类型 | 说明 |
|------|------|------|
| userId | string (UUID) | **新增**：归属用户 |
| （其余字段不变） | — | id、destination、days、budget、status、items、createdAt、updatedAt 等 |

状态转换不变：`draft → confirmed`（行程）、`proposed → confirmed | replaced | removed`（行程项）。新增约束：`list/get/remove/export` 均按归属用户过滤。

## 关系

```text
User 1 ──── n Conversation
User 1 ──── n Itinerary
Conversation n ──── 0..1 Itinerary   （通过 itineraryId）
SessionToken n ──── 1 User           （内存）
```

## 存储布局（加密边界）

- `users.enc`：整份用户列表（含 username/passwordHash/role）整体 AES-256-GCM 加密。
- `conversations/<id>.enc`：单会话（消息正文 + 归属 + 关联行程）加密。
- `index.json`：行程明文索引，仅含 `id / ownerId / status / createdAt / updatedAt` 等非敏感最小字段。
- `<itineraryId>.enc`：单行程密文（现有，不变）。

所有含用户名、会话正文、行程内容的写入路径均走加密；日志只记录内部 id 与操作类型，不记录用户名/密码/正文。