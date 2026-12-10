# 技术研究：用户账号与会话隔离

本文件归档 `/speckit-plan` Phase 0 的技术选型结论。

## R1. 密码如何存储与校验

- **Decision**: 使用 Node 内置 `node:crypto` 的 `scrypt` 派生口令哈希，每个用户独立随机盐，参数 `N=2^15, r=8, p=1`；校验用 `crypto.timingSafeEqual` 常量时间比较。
- **Rationale**: 满足宪法 Ⅳ「密码不以可逆形式保存」与「哈希 + 加盐」要求；`scrypt` 是内存困难的 KDF，抗 GPU 暴力破解；无原生依赖，避免引入 bcrypt/argon2 的编译与供应链负担（项目是纯 TypeScript + ESM）。
- **Alternatives considered**: bcrypt / argon2（更强但需原生编译或 WASM，增加复杂度）；SHA-256（快、无加盐抗性，不满足宪法安全要求）——均不采用。

## R2. 登录态与会话令牌

- **Decision**: 登录成功签发**不透明 Bearer 令牌**（`crypto.randomBytes(32)` 的 base64），存于服务端内存 Map（token → userId + expiresAt）；受保护接口要求 `Authorization: Bearer <token>`。
- **Rationale**: 与 SPA 前端模式天然契合（前端持久化在内存/localStorage，程序内注入请求头）；服务端令牌可即时吊销——登出删除该令牌、改密/重置密码将该用户全部令牌失效，天然满足「改密后旧会话失效」的边界要求；逻辑简单且可测试。
- **Alternatives considered**: JWT（无状态但改密后无法即时吊销，需额外维护吊销表与本方案复杂度相当）；Cookie + Session（需配置 CORS/credential，跨端口开发繁琐）——均不采用。
- **Tradeoff 记录**: 内存 Map 使服务重启后所有登录态失效、需重新登录。对本自托管小规模场景是可接受的简化；若后续要求登录态跨重启，可把令牌撤销表迁移到加密的会话存储文件。

## R3. 用户账号如何持久化

- **Decision**: 新增「加密用户仓库」：单个 `users.enc` 文件，AES-256-GCM 加密整份用户列表 JSON（每项含 `id`、`username`、`role`、`passwordHash`、`createdAt`、`updatedAt`）。建号/登录/改角色/改密均「解密 → 线性扫描 → 修改 → 重加密写回」（原子写复用 `cipher` 与既有原子写套路）。
- **Rationale**: 用户名属「身份标识」，按宪法 Ⅳ 必须加密落盘；把整份用户列表作为一个密文文件，避免任何明文索引泄露用户名。用户规模为数十量级，线性扫描成本可忽略。
- **Alternatives considered**: 用户名明文索引 + 每用户一份密文（查询快但用户名明文落盘，越宪法红线）；独立 SQLite（引入新存储依赖，超出「简单逻辑」范围）——均不采用。

## R4. 会话历史如何跨登录持久化

- **Decision**: 会话（对话）从当前 `routes.ts` 的内存 `conversations` Map 改为**加密落盘**：每个会话保存 `{ id, userId, itineraryId, messages: [{role,text,ts}], createdAt, updatedAt }`，消息正文加密。继续会话时用已保存的 `itineraryId` 重新装配 Pi Agent（现有 `continuationItinerary` 机制），并将会话历史作为上下文注入，行程仍以加密存储中的 Itinerary 为唯一事实源。
- **Rationale**: 满足「会话与行程按用户持久化并隔离」。Pi Agent 的 `state.messages` 是内存态、无现成跨进程恢复 API，故不追求二进制级恢复 Pi 会话，而是沿用项目既有的「结构化续用」模式：以行程为准重建上下文、以脱敏文本投影保存历史消息用于回显与列表。
- **Alternatives considered**: 深度序列化/反序列化 Pi Agent 全量状态（依赖 Pi 内部实现，脆弱且未公开保证）；仅隔离不持久化（已被澄清结果排除）——均不采用。

## R5. 权限模型与鉴权点

- **Decision**: 角色为 `"admin" | "user"` 两级。鉴权中间件 `requireAuth` 解析令牌得到当前用户；`requireAdmin` 叠加管理员校验。路由级授权：`/users*` 仅管理员；`/conversations*` 与 `/itineraries*` 仅登录用户且按 `userId` 归属过滤；`/auth/change-password` 仅登录用户本人。
- **Rationale**: 与澄清结果「管理员/普通用户两级」一致；归属以会话与行程的 `userId` 字段比对实现越权拒绝（返回 404 而非 403，避免泄露资源存在性）。
- **Alternatives considered**: 细粒度能力位（被澄清结果排除）；仅前端隐藏（不真实安全）——均不采用。

## R6. 首个管理员如何产生

- **Decision**: 启动时读取环境变量 `ADMIN_USERNAME` / `ADMIN_PASSWORD`（或 `BOOTSTRAP_ADMIN` 组合）；若用户仓库为空且两者已配置，则以这些值创建首个管理员账号；未配置则跳过（此时系统无账号可用，需配置后启动）。同时保证「始终至少一名管理员」——降级或删除最后一名管理员被拒绝。
- **Rationale**: 符合澄清结果「仅管理员创建 + 首位管理员经安全初始化产生」；复用现有 `loadEnv` 的启动校验风格（密钥等强依赖在启动时报错）。
- **Alternatives considered**: 「第一个注册者为管理员」（与「不开放自助注册」冲突，排除）；硬编码默认管理员密码（不安全，排除）。

## R7. 会话与行程的归属如何落盘

- **Decision**: `Itinerary` 增加 `userId` 字段（密文内）；明文索引 `ItineraryIndexEntry` 增加 `ownerId`（内部 UUID，非用户名，仅用于按用户过滤 `list`）。会话历史文件以 `conversations/<id>.enc` 存放，并维护每会话元数据（id、userId、itineraryId、时间戳）用于列表。
- **Rationale**: 明文索引只暴露「不可逆的内部 ownerId↔行程 id」关联，不含用户名等可识别标识，符合「索引最小非敏感」的既有设计；ownerId 为随机 UUID，无法反推真实身份。
- **Alternatives considered**: 用户名/明文 owner 放入索引（越红线）；list 时逐个解密全部行程过滤（慢且放大解密面）——均不采用。