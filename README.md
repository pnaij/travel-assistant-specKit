# 旅行助手（Travel Assistant）

通过多轮对话规划行程的旅行助手：用户在 Web 前端与助手对话，助手逐步收集目的地、
日期、人数与偏好，生成并迭代行程草稿，支持保存、查看与导出。

- 后端：Python 3.13 + FastAPI + LangChain/LangGraph，LLM 默认 DeepSeek
- 天气：和风天气（QWeather）；地图：高德 Web 服务 API
- 对话持久化：JSONL（append-only，`data/conversations/{id}.jsonl`）
- 前端：React + Vite + TypeScript

## 目录结构

```text
src/travel_assistant_speckit/
├── api/          # FastAPI 应用与路由
├── agents/       # LangGraph 状态机（对话规划）
├── models/       # pydantic 领域模型
├── services/     # LLM / 天气 / 地图 / 导出适配器
└── storage/      # JSONL 持久化
frontend/         # React 前端
tests/            # 后端测试（unit / integration / contract）
```

## 快速开始

### 环境变量

复制 `.env.example` 为 `.env` 并填写：

```bash
DEEPSEEK_API_KEY=...
AMAP_KEY=...
QWEATHER_API_KEY=...
QWEATHER_BASE_URL=...
```

### 后端

```bash
uv sync
uv run uvicorn --factory travel_assistant_speckit.api.app:create_app --reload
```

### 前端

```bash
cd frontend
npm install
npm run dev
```

打开前端地址（默认 http://localhost:5173），即可开始多轮对话规划。

## 测试与质量门禁

```bash
# 后端
uv run ruff check .
uv run mypy src
uv run pytest --cov --cov-fail-under=80

# 前端
cd frontend && npm run lint && npm test
```

测试对 LLM / 天气 / 地图一律使用 fake，不依赖真实网络或密钥。