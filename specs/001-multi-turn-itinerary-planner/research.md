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

## R3: 天气服务 wttr.in

- **决策**: 调用 `https://wttr.in/<location>?format=j1` 获取 JSON 天气（当前/预报），
  通过 `httpx` 客户端访问，超时设为 5s；无需 API key。
- **理由**: wttr.in 免费、免 key、返回标准 JSON，适合 MVP；失败时降级为"天气不可
  用"，不阻塞行程生成。
- **备选**: OpenWeatherMap（需 key、配额）、高德天气 API（需 key）——均为合理替代。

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