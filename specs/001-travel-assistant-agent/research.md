# Research & Decisions

Phase 0 输出：解决 Technical Context 中的技术选型与关键设计点。

## R1: Pi Agent 底座选型（通用运行时，而非 coding-agent）

- **Decision**: 后端直接基于 `@earendil-works/pi-agent-core` 的 `Agent` 类构建旅行 Agent：用 `@earendil-works/pi-ai` 的 `createModels()` + `deepseekProvider()`（`@earendil-works/pi-ai/providers/deepseek`）装配模型，用 `AgentTool[]`（参数经 `@earendil-works/pi-schema` 的 `obj`/`str` 定义）把高德/和风能力挂到 `agent.state.tools`，用 `agent.subscribe()` 订阅流式事件（`message_update`/`turn_end` 等），经 `agent.prompt()` 驱动对话；系统提示词经 `initialState.systemPrompt` 注入。
- **Rationale**: 旅行助手是垂直领域 agent，不是编码任务，不应把 `pi-coding-agent`（面向 cwd/会话持久化/编码 Harness 的 CLI 产物）当引擎。`pi-agent-core` 是通用「有状态 agent + 工具执行 + 事件流」运行时，正是所需底座；它对 `pi-ai`/`pi-schema` 的组合方式与 `pi-coding-agent` 内部一致——我们借鉴这套组合逻辑，而非引入 coding-agent 本身。
- **Alternatives considered**: (a) `pi-coding-agent` —— 编码专用 Harness，耦合 cwd / 会话文件持久化 / 编码工具链，与旅行场景不匹配，弃；(b) `pi-durable` Harness —— 崩溃恢复/持久域更强，但 README 标注 Experimental，MVP 不引入；(c) CLI/JSON/RPC 子进程 —— 进程外集成的运维与流式拼接成本更高，SDK 直连更简洁。

## R2: LLM —— DeepSeek

- **Decision**: 使用 `@earendil-works/pi-ai` 的 `deepseekProvider()`，凭据走 `DEEPSEEK_API_KEY`。
- **Rationale**: Pi 对 DeepSeek 是一等 provider（`packages/ai/src/providers/deepseek.ts`，OpenAI-compatible completions API，baseUrl `https://api.deepseek.com`），无需自写适配；DeepSeek 中文能力强、成本低，契合中文旅行场景。
- **Alternatives considered**: Anthropic/OpenAI 等需另配凭据与环境，且用户已明确指定 DeepSeek。

## R3: 隐私与持久化（宪法 IV）

- **Decision**: Pi 对话保持 `pi-agent-core` 内存态（`Agent` 默认只把消息存在 `agent.state.messages`，不落盘）；行程与偏好由自建加密存储落盘（AES-256-GCM，密钥来自 `TRAVEL_ENCRYPTION_KEY` 环境变量）。新会话开始时解密载入既有行程作为上下文（注入 `initialState.messages` 或系统提示词），以支持跨会话继续调整（FR-010）。
- **Rationale**: `pi-agent-core` 无默认磁盘持久化，天然不把含行程/位置的对话明文写盘，满足宪法 IV；结构化行程与偏好单独加密落盘，二者组合同时满足「跨会话可继续」（spec FR-010）与「不落明文」（spec FR-008 / 宪法 IV）。
- **Alternatives considered**: (a) 引入 `pi-durable`/`pi-coding-agent` 的会话持久化再覆写做加解密 —— 增加侵入与复杂度，且 `pi-agent-core` 内存态已足够，弃；(b) `pi-durable` + 自定义 Storage —— 可加密但 API Experimental。
- **密钥管理**: `TRAVEL_ENCRYPTION_KEY` 为 32 字节 base64，经环境变量注入；缺失时后端启动即报错，绝不降级为明文存储。

## R4: 外部调用韧性（宪法 III）

- **Decision**: 统一 `HttpClient`：`fetch` + `AbortController` 超时；指数退避 + 抖动重试；错误分类（可重试：超时/5xx/429；不可重试：4xx 参数/鉴权）；有限最大重试次数。DeepSeek、高德、和风所有出站请求一律走此封装。
- **Rationale**: 满足宪法 III 的硬约束，避免每处调用各自实现、口径不一。
- **Alternatives considered**: 第三方重试库（`got`/`p-retry` 等）—— 引入额外依赖；自建轻量封装足够且更易测。

## R5: 第三方服务适配器（高德、和风）

- **Decision**: 每服务一个适配器模块，返回统一内部类型；所有出站请求走 R4 的 HttpClient；凭据经 `AMAP_KEY`、`QWEATHER_KEY` 注入。
  - **高德 Web 服务 API**（REST、key 鉴权）：POI 搜索、地理编码、公交/驾车/步行路线规划——提供景点、酒店、餐饮、当地交通数据。
  - **和风天气 API**（REST、key 鉴权）：城市查询定位 + 逐日天气预报——辅助按天排程。
- **Rationale**: 与 spec 假设一致（内容来自外部数据源，不自建内容库）；适配器隔离厂商差异，便于后续替换或扩展。
- **Alternatives considered**: 自建景点/酒店内容库 —— 维护成本高、覆盖不全，且与 spec 假设相悖。

## R6: 前端流式交互

- **Decision**: 后端把 Pi 的 token 流经 SSE（Server-Sent Events）推给 React 前端；生成的行程结构化数据随 `itinerary` 事件下发。
- **Rationale**: 流式显著提升体感（首 token 秒级）；SSE 单向、实现简单，匹配「聊天生成行程」场景。
- **Alternatives considered**: WebSocket —— 双向能力当前不需要，成本更高。

## R7: 测试策略（宪法 V）

- **Decision**: Vitest 单元测试（加解密往返、重试分类与退避、工具参数校验）+ 集成测试（用 Pi `faux` provider 模拟 LLM，mock 高德/和风，验证「生成 → 调整」闭环）。
- **Rationale**: 满足宪法 V，覆盖超时/重试/加密这些静默高代价路径；`pi-ai` 自带 `faux` provider，可离线跑集成测试、不依赖真实 API 与密钥。
- **Alternatives considered**: 仅手工验证 —— 无法持续保证两条硬约束不退化，被宪法 V 排除。