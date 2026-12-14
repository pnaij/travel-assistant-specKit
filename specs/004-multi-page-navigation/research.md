# Research: 多页面导航与内容重叠修复（Rev 2）

> Rev 2 相对 Rev 1 的三处实质变化：①顶部导航 → 左侧边栏；②新增「思考中」指示；③新增生成可打断。其余（行程列表/详情、角色控权、改密跳转）结论沿用。

## R1 布局与导航：左侧边栏 vs 顶部导航

- **Decision**: 采用左侧边栏布局。侧边栏自上而下承载：品牌/当前账号、页面切换入口（「聊天」「我的行程」）、当前用户会话列表、底部固定用户操作（修改密码、用户管理[仅 admin]、登出、主题切换）。主内容区一次只渲染一个当前视图。
- **Rationale**: Rev 2 评审否决「顶部导航 + 内联区块」；侧边栏是全局信息架构的骨架，会话列表天然贴近「聊天」入口，账户操作固定于底部与规范一致。
- **Alternatives**: 顶部导航 + 下拉会话（Rev 1 方案，被否决）；顶部导航 + 抽屉会话（信息架构仍不符预期）。

## R2 会话列表状态提升（ChatView → App）

- **Decision**: 会话列表与「当前会话选中态」提升至 `App`（单数据源）；`Sidebar` 渲染列表、`ChatView` 消费选中态。`ChatView` 仍自持消息/流式/行程/生成态等会话内状态，并保持 `hidden` 常驻挂载以保活。
- **Rationale**: 侧边栏展示会话列表需跨视图访问会话状态，ChatView 私有则 Sidebar 无从渲染；仅提升「列表 + 选中态」而非全部状态，避免过度耦合，同时保活往返切换（FR-014）。
- **Alternatives**: Portal 把 `SessionList` 传送到侧边栏（反模式）；全量状态提升（不必要）。

## R3 「思考中」指示

- **Decision**: 以「已发送、尚未收到首个 token」界定 thinking。引入 `GenerationPhase = "idle" | "thinking" | "streaming"` 取代裸 `busy` 布尔：发送后置 `thinking`，收到首个 `onToken` 置 `streaming`，输出区下方在 `thinking` 时渲染「思考中」。
- **Rationale**: 规范明确「思考中」= 已发送但尚未开始正文；首个 token 天然是分界，无需后端新增事件。
- **Alternatives**: 后端增加 `thinking` 事件——不必要，徒增协议复杂度。

## R4 打断（中断通道）：前端 AbortController + 后端 Agent.abort()

- **Decision**: 前端 `sendMessage` 接受 `AbortSignal` 并透传 `authFetch → fetch`；「打断」触发 `AbortController.abort()`。后端消息 SSE 路由监听 `req` 的 `aborted`（及 `res` 的 `close`）事件，调用 `session.agent.abort()` 停止本轮 Pi Agent 运行；`writeEvent` 以 `ended` 闭包对已关闭连接写入 no-op。
- **Rationale**: Pi `Agent` 提供 `abort()` 与逐-run `signal`（`agent-loop.d.ts`），是宪法 I 允许的官方中断通道，无需 fork。fetch 中止即断开底层连接，后端据此检测并停止后台空转（FR-011）。
- **Alternatives**: (1) 单独 `POST /conversations/:id/cancel` 端点——需额外「会话→运行」状态映射，前端也无需显式取消接口；(2) 不通知后端——违背 FR-011「避免后台空转」。

## R5 打断后的前端状态收敛

- **Decision**: 打断后把已累积的 `assistant` 部分作为助手消息落定（**为空则不追加**，符合边例「尚未输出任何 token」），清空 streaming、phase 回 `idle`，输入框/发送按钮恢复可用；abort 与错误路径区分开（不渲染「外部服务不可用」）。
- **Rationale**: 规范要求「保留已生成部分内容」且「打断后可再次发送、不与上轮残留混淆」。abort 是用户主动行为，不应呈现为故障。
- **Alternatives**: 打断也把部分消息落盘到后端——本轮已中止，后端不持久化，前端内存保留即可（与 R4 一致）。

## R6 行程列表摘要富化（`days`）——已实现

- **Decision**: 保持 Rev 1 结论：`GET /api/itineraries` 摘要新增非敏感 `days?`，**不返回 `destination`**。本项已在工作区落地（`ItineraryIndexEntry.days?`、`list()` 透出、前端 `ItinerarySummary.days?`），本计划仅保留契约与测试，不再改动。
- **Rationale**: 避免重复劳动；宪法 IV 边界结论不变（`days` 纯数字非位置/身份）。
- **Alternatives**: 见 Rev 1 R2（列表仅日期/状态、或把 destination 入明文索引[违宪]）。

## R7 行程详情页复用 ItineraryView

- **Decision**: 「行程详情」视图通过 `getItinerary(id)` 取全量，复用既有 `ItineraryView` 渲染（按天分组、费用合计、可折叠、删除二次确认）。
- **Rationale**: `ItineraryView` 已是成熟的只读行程卡片，避免重复实现与分叉。
- **Alternatives**: 新建详情组件——重复劳动，否决。

## R8 会话上下文保持

- **Decision**: `ChatView` 常驻挂载（非激活视图用 `hidden` 隐藏而非卸载），会话/消息/流式/生成态在视图切换时不销毁；会话列表/选中态已提升至 App（R2），保证侧边栏与聊天页一致。
- **Rationale**: FR-014 要求往返切换不丢会话与历史，且生成中途切换视图再返回不丢「思考中/打断」态（边例）。

## R9 改密成功后的跳转

- **Decision**: 改密成功后沿用既有「吊销令牌 → logout → user 置空 → 渲染登录页」链路；改为独立视图时该链路仍成立，仅移除内联定位样式冲突。
- **Rationale**: 身份失效由 `useAuth` 全局状态驱动，与视图形态（侧边栏/顶部）无关。

## R10 角色控权入口

- **Decision**: 侧边栏账户操作按 `user.role` 渲染；「用户管理」仅 admin 可见/可达；普通用户无可达路径。后端 `/users/*` 已有 `requireAdmin` 兜底，前端不渲染即可，不重复造后端鉴权（FR-012）。
- **Rationale**: 角色隔离是既有账号体系的延续；前后端双重拦截，普通用户 100% 不可达（SC-005）。