# Data Model: 会话导航与管理员体验改进

## 既有部署边界

用户和会话继续使用加密本地文件。进程内所有修改同一仓库的写操作必须串行；不支持多后端实例同时写同一 `DATA_DIR`。任何标题、人工命名或消息保存都不得覆盖同一密文对象中并发写入的字段。

`Conversation.createdAt` 创建后保持不变；`Conversation.updatedAt` 在标题状态或内容改变时更新，`createdAt` 决定列表排序。合法 `titleStatus` 为：有非空标题时 ready（auto/manual），有消息的未命名会话为 pending，生成失败为 failed；空会话保持 pending，不把 failed 留给未尝试过的空白会话。

## User

| 字段 | 类型 / 约束 |
|---|---|
| `id` | 不可变 UUID；比较操作者和目标时使用此字段，不用用户名 |
| `username` | 规范化后唯一；沿用 3–64 位 Unicode 字母/数字/`.`/`_`/`-` |
| `passwordHash` | 只用于认证，不出现在任何账号响应或日志中 |
| `role` | `"admin" | "user"`；建号请求缺省为 `"user"` |
| `createdAt` / `updatedAt` | ISO 时间戳 |

**角色不变式**：
- 管理员可以把自己设回 `admin`，但禁止将自己改为 `user`；即使存在其他管理员也一样。
- 管理员可将其他用户提升/降低，但系统至少保留一位管理员。
- 规则与写入在同一仓库变更步骤中判断；普通用户在任何变更入口都被拒绝。
- 建号同一时刻的同规范化用户名最多成功一次；重复返回 `409`。

## Conversation（密文新增）

| 字段 | 类型 / 约束 |
|---|---|
| `id`, `userId` | 既有 UUID，归属验证沿用 owner-only；错误统一 `404` |
| `itineraryId` | 既有可空行程关联 |
| `messages` | 既有脱敏消息；标题生成不追加系统消息或摘要消息到此列表 |
| `title` | `string | null`，缺省 `null`；没有任何标题时前端回退创建日期 |
| `titleSource` | `"auto" | "manual" | null`；旧数据缺省 `null` |
| `titleStatus` | `"pending" | "ready" | "failed"`，旧数据缺省 `"pending"` |
| `createdAt`, `updatedAt` | 既有 ISO 时间戳；标题状态变化不改变消息排序依据 `createdAt` |

标题非空上限为 60 个 Unicode 码点；自动生成上限 24 个码点，去掉首尾引号、空白及换行，禁止将错误文本保存成标题。`titleStatus="ready"` 必须有非空标题；自动任务只在最新会话仍是未命名/失败状态且快照版本仍适用时提交。已进入人工状态则后台自动放弃。

明文 `conversations/index.json` 仍仅含 UUID、行程关联和时间戳。标题经逐条 owner-scoped 密文读取后进入 API；不新增明文标题或对话正文索引。

## ConversationSummary（API）

在原有 `id` / `itineraryId` / `createdAt` / `updatedAt` 上新增：

- `title: string | null`
- `titleSource: "auto" | "manual" | null`
- `titleStatus: "pending" | "generating" | "ready" | "failed"`

`generating` 仅为持久 `pending`/`failed` 与本进程进行中任务的合并投影；不增加新的持久任务表。列表更新若缺新字段，前端仍按日期标题展示，兼容旧服务。

### 状态转换

```text
无消息 + pending --生成/重试--> pending（不调用模型、200 返回）
有消息 + pending/failed --POST title--> generating（202，合并重复任务）
generating --内容有效且当前未人工/自动命名--> ready(titleSource=auto)
generating --校验/模型/超时失败--> failed(title=null)
pending/failed/ready(auto|manual) --人工 PUT--> ready(titleSource=manual)
generating --显式人工 PUT--> ready(titleSource=manual; 旧任务结果丢弃)
ready(auto|manual) --POST title--> 原状态不变（200，不调用模型）
ready --新增消息/再次正常退出--> 原状态不变，不自动重写
服务停止/重启 --generating--> pending/failed + 手动重试（不伪造 ready）
```

若本会话消息在快照后更新，允许保留首次退出的摘要，但完成时基于最新对象只更新标题，不把旧消息写回。快照包含 `messageCount`。标题任务开始时等待已在途聊天的入库；在等待期间有更早旧任务结果的，不覆盖后来已完成的自动标题。人工标题始终优先。

## TitleGenerator 注入契约

```typescript
generateTitle(input: {
  messages: ConversationMessage[];
  signal: AbortSignal;
}): Promise<string>; // 返回已规范化的非空标题，不合格或失败时 reject
```

不将模型原始 `AssistantMessage` 暴露给路由或前端。下层 Pi 配置仅存在服务端，测试通过注入替身控制成功、延迟、错误、空返回与并发次数。

## 会话运行协调

每个会话同一进程最多一条生成中聊天轮次和一条标题任务。标题任务先等当前内部轮次完成，再读取已保存消息；与之后新轮次并发时，通过仓库 `update(id, current => ...)` 只写标题字段。重复触发返回同一任务结果，不重复调用模型。

## SidebarPreference（本设备）

- `SidebarPreference.key`：`travel-assistant-sidebar-collapsed:<userId>`。
- `SidebarPreference.value`：`"true"` 紧凑 / `"false"` 展开；无记录、非法值或存储不可用默认展开。
- `SidebarPreference.scope`：仅由当前登录用户切换；切换用户时重新读取该用户键。
- 不包含会话内容或凭据，不向其他设备或多后端用户同步。
