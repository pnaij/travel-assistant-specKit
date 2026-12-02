# Research: 多轮对话行程规划助手

本文件记录 Phase 0 的技术选型与决策，用于消解 Technical Context 中的未知项。

## R1: LLM 接入与默认模型

- **决策**: 通过 LangChain 的 `langchain-deepseek` 包（`ChatDeepSeek`）接入 DeepSeek，
  默认模型 `deepseek-chat`；provider 与 model 通过 `DEEPSEEK_API_KEY` / `DEEPSEEK_MODEL`
  环境变量配置。
- **理由**: DeepSeek 提供 OpenAI 兼容的对话接口，成本较低且中文能力强，契合中文旅行
  助手场景；保留 LangChain 抽象便于测试注入 fake 并在后续切换供应商。
- **备选**: Anthropic Claude、OpenAI GPT、本地开源模型——通过 LangChain 抽象均支持，
  仅需改配置与依赖包。

## R2: LangGraph 编排模式

- **决策**: 用 LangGraph 有向状态机组织对话：节点为
  `collect_info → clarify → generate → revise → save`，状态以 pydantic 对象承载
  （对话上下文 + 已收集偏好 + 行程草稿）。
- **理由**: LangGraph 天然匹配"多轮、有状态、可中断恢复"的行程规划流程，节点单一
  职责便于单元测试；与章程"单一职责、可测试性"原则一致。
- **备选**: 手写会话循环（状态散落、难测试）、单次 prompt 一次性生成（无法多轮）。

## R3: 天气服务 和风天气（QWeather）

- **决策**: 调用和风天气实时天气接口
  `GET {API Host}/weather/v1/current/{纬度}/{经度}`（经纬度各保留两位小数），经
  `httpx` 访问、超时 5s；API key 由 `QWEATHER_API_KEY`、专属 API Host 由
  `QWEATHER_BASE_URL` 环境变量注入，key 经请求头 `X-QW-Api-Key` 传递；目的地先经高
  德地理编码（`MapService.coordinates`）解析为经纬度再查天气，将响应 `temperature.
  value`（摄氏温度）与 `condition.text`/`condition.code` 归一化为 `temp_C`/`text`/
  `code`。
- **理由**: 用户指定和风天气；其新版 Web API 按经纬度返回结构化实时天气。失败时降级
  为"天气不可用"，不阻塞行程生成。
- **备选**: wttr.in（免 key，但数据源与稳定性一般）、OpenWeatherMap（配额）、高德天
  气 API（需 key）——均为合理替代。

## R4: 地图服务 高德（Amap）

- **决策**: 后端使用高德 Web 服务 API（地理编码、POI 搜索、路线距离）用于行程点位
  校验与距离估算，key 经 `AMAP_KEY` 环境变量注入；前端地图展示用高德 JS API，key
  经前端构建注入。
- **理由**: 用户指定高德；Web 服务 API 提供行程规划所需的 POI 与距离数据，前端 SDK
  提供可视化地图。
- **备选**: Mapbox、Leaflet+OSM——功能等价，但用户已指定高德。

## R5: 对话持久化 JSONL

- **决策**: append-only JSONL 文件，每行一条事件（用户消息 / 助手消息 / 行程快照 /
  保存动作），按会话 ID 分文件存于 `data/conversations/{id}.jsonl`；启动时重放事件
  重建会话状态。
- **理由**: JSONL 人文可读、便于增量追加与审计、免数据库运维，契合 MVP 与"契约可
  测"要求；重放机制天然支持恢复与跨会话历史。
- **备选**: SQLite（更强查询但引入依赖与 schema 迁移）、内存字典（断电即丢）。

## R6: 前后端通信

- **决策**: v1 采用 REST/JSON（FastAPI），`POST /conversations/{id}/messages` 同步
  返回助手回复；流式输出（SSE）留待后续。
- **理由**: REST 简单、可契约测试；MVP 聚焦行程规划正确性，流式体验非必需。
- **备选**: SSE/WebSocket 流式（体验更好，复杂度更高，延后）。

## R7: 测试与外部服务隔离

- **决策**: 天气、地图、LLM 均定义为可注入接口；测试用 fake（LLM 用脚本化假模型，
  天气/地图用录制响应），确保确定性、无真实网络依赖（符合章程原则二）。
- **理由**: 章程要求测试快速、确定、可重复，且不得依赖真实外部服务。

## R8: 依赖清单

- 后端：`langchain-core`、`langgraph`、`langchain-deepseek`、`fastapi`、`uvicorn`、
  `httpx`、`pydantic`；开发：`pytest`、`pytest-cov`、`ruff`、`mypy`。
- 前端：React、Vite、TypeScript；测试：Vitest、React Testing Library。
- 均锁定版本范围，符合章程依赖策略。

## R9: 前端视觉设计系统（design token）

- **决策**: 用 CSS 自定义属性（`--color-*`、`--space-*`、`--text-*`、`--radius-*`、
  `--shadow-*`）集中定义设计 token，单一来源维护于 `frontend/src/styles/tokens.css`；
  组件经 CSS Modules 引用，避免魔法值散落。
- **理由**: token 化使色彩、间距、字号一致可控，后续换主题只需改 token；零新增依
  赖，符合章程「默认最小依赖」；CSS Modules 提供作用域隔离，避免全局类名污染。
- **备选**: Tailwind CSS（原子类高效但引入构建依赖与学习成本，违反 YAGNI）、
  CSS-in-JS（运行时开销与额外依赖）、组件库如 Ant Design / shadcn（依赖重，超出
  MVP 需要）。

## R10: 布局与响应式策略

- **决策**: 移动优先单列（<768px，聊天 + 吸底输入框）；桌面两栏（聊天左、行程卡右，
  行程卡常驻）；移动端行程卡置于聊天上方，可折叠/展开。
- **理由**: 旅行规划以手机为主；两栏让桌面用户同时看对话与行程，减少来回滚动。
- **备选**: 三栏（左历史会话、中对话、右行程，超出 MVP，YAGNI）、单一聊天流内嵌行
  程卡（信息密度低、难扫读）。

## R11: 消息与行程的呈现方式

- **决策**: 消息用气泡区分角色（用户右/主色、助手左/浅底）；行程用「天」卡片 + 活
  动时间线结构化渲染，活动项带类型图标（内联 SVG）；助手自由文本保留换行
  （`white-space: pre-line`）。
- **理由**: 行程已是结构化 JSON，用组件渲染比把 markdown 塞回文本更可读、可访问、
  可测试；避免 v1 引入 markdown 渲染库。
- **备选**: 引入 `react-markdown` 渲染助手文本（支持加粗/列表，但增加依赖且行程本已
  结构化）、纯文本直出（不可读）。

## R12: 状态反馈与交互

- **决策**: 发送期间禁用输入并显示「思考中」占位；统一 `toast` 组件替代
  `window.alert`；消息区自动滚动到底部；错误统一捕获并映射为可恢复提示（API 层抛
  `ApiError` + 页面级捕获）；导出提供「复制到剪贴板」与「下载 .txt」两种方式。
- **理由**: 多轮对话中加载与错误反馈直接影响可用性（SC-002）；`alert` 阻塞且样式不
  可控，不适合正式产品。
- **备选**: 流式输出（SSE，体验更好但需后端改造，延后）、骨架屏（对文本型对话价值
  有限）。

## R13: 前端组件拆分与测试

- **决策**: 表现组件（`MessageBubble`/`DayPlanCard`/`Composer` 等）与容器
  （`ConversationPage`）分离；容器持有状态并编排 API，表现组件只接收 props 渲染；关
  键交互（发送禁用、自动滚动、空状态、错误态）经 Vitest + RTL 覆盖。
- **理由**: 分离使组件可独立测试、可复用，符合章程「单一职责」；纯渲染组件测试确定、
  快速。
- **备选**: 单文件大容器（难测试、难维护）。

## R14: 模型中心的 agent 架构（decide + 确定性护栏）

- **决策**: 用单一 `decide` 模型节点输出 `{action, reply, slots}`（一次调用完成意图 + 抽
  槽 + 自然回复），替代 `_extract + 硬编码 _route/_clarify/_off_topic`；其后接一个确定性
  `validate` 护栏节点。
- **理由**: 模型是唯一决策者与文案来源，符合「不要硬编码、围绕模型」；护栏保持
  FR-003/004/009 与 SC-004 的确定性。
- **备选**: 完整 ReAct 工具循环（更灵活，但硬约束难以 100% 保证、延迟/成本高、超 MVP）；
  纯 prompt 无护栏（违反 SC-004）。

## R15: 结构化输出与工具调用（DeepSeek）

- **决策**: 兼容基线沿用 JSON-over-chat（`extract_json_object`）承载 decide 的决策对象与
  generate/revise 的行程对象；在确认 DeepSeek 工具调用稳定后，可选升级
  `bind_tools`/`with_structured_output` 提升 schema 确定性。
- **理由**: 现有 JSON 解析已可测且与 DeepSeek chat 兼容；工具调用减少解析脆弱性但增加供
  应商耦合与链路复杂度。
- **备选**: 立即全面切工具调用（schema 更强，风险更高）。

## R16: 确定性护栏（guardrails）

- **决策**: `validate` 节点是唯一允许否决模型决策的代码；合并 `slots`，校验 FR-003（关键
  项缺失）、FR-004（矛盾）、FR-009（越界），仅在违反硬约束时把 action 强制为 ask 并给确
  定性纠正文案；不参与正常话术。
- **理由**: 硬约束必须 100% 确定（SC-004），不能交给 prompt；护栏是「模型文案 + 代码兜
  底」的平衡点。
- **备选**: 依赖 prompt 遵守（不确定）；护栏触发后再调模型（多一次调用、仍不确定）。

## R17: 跨轮状态注入

- **决策**: `decide`/`generate`/`revise` 注入全量 facts + 当前 itinerary + 有界「最近 N 轮」
  消息历史；由 JSONL 重放重建状态，注入前截断到窗口。
- **理由**: 模型需要上下文才能自然决策；有界窗口避免 token 无界增长。
- **备选**: 不注入历史（丢失跨轮语境）；无界全量历史（token/成本增长）。

## R18: 配置完整性（base_url 接线）

- **决策**: `DeepSeekChatModel`/`build_llm` 接收并传递 `deepseek_base_url`，由
  `Settings.from_env` 提供；app.py 调用处传入全量配置。
- **理由**: `.env` 已配置 `DEEPSEEK_BASE_URL`（用户自定义端点/网关），当前被静默忽略。

## R19: 工具化外部服务（weather/map）

- **决策**: 把天气与地图作为 agent 工具暴露（`get_weather(destination)`、
  `get_coordinates`/`get_distance`），`generate` 生成前查询、作为事实注入上下文，模型据实
  写入 `reply`；失败继续无损降级（FR-012）。
- **理由**: 「代码产出事实、模型产出措辞」的分离，比在代码里拼接天气句子更贴合 agent。
- **备选**: 保持 generate 内联调用 + 模板拼接（A-7 现状）。