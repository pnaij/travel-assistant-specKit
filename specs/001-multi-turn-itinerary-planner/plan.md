# Implementation Plan: 多轮对话行程规划助手

**Branch**: `001-multi-turn-itinerary-planner` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-multi-turn-itinerary-planner/spec.md`

## Summary

实现一个通过多轮文本对话规划行程的旅行助手。用户在 Web 前端与助手对话，助手基
于 LangGraph 编排 + LLM 逐步收集目的地/日期/人数/偏好，生成并迭代行程草稿，并
支持保存、查看与导出。后端采用 Python + LangChain/LangGraph，天气数据来自
wttr.in，地图使用高德，对话以 JSONL 持久化；前端采用 React。

## Technical Context

**Language/Version**: Python 3.13（后端）；TypeScript（前端，Node 20+）

**Primary Dependencies**: LangChain + LangGraph（agent 编排）、FastAPI（HTTP API）、
httpx（外部 HTTP 调用）、pydantic（模型）、pytest（测试）；前端 React + Vite +
TypeScript

**Storage**: JSONL 文件（对话持久化，append-only，位于 `data/`）

**Testing**: pytest（后端，含 `unit/`、`integration/`、`contract/`）；Vitest +
React Testing Library（前端）

**Target Platform**: Web 浏览器（前端）+ 本地/远程服务进程（后端）

**Project Type**: Web 应用（React 前端 + Python 后端 API）

**Performance Goals**: 后端编排（不含外部调用）p95 < 200ms；天气/地图调用设置超时
与降级，避免阻塞对话

**Constraints**: 外部服务（wttr.in、高德、LLM）失败必须可降级且不向用户暴露原始错
误；密钥仅经环境变量注入且不得写入日志

**Scale/Scope**: 单用户 MVP；跨轮次在同一会话内保持上下文，跨会话通过保存/查看提供

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 章程原则 | 落地方案 | 状态 |
|----------|----------|------|
| 一、代码质量 | 后端 `ruff` + `mypy --strict`；前端 ESLint + `tsc --noEmit`；PEP 8 命名；圈复杂度 ≤10 | ✅ |
| 二、可测试性/测试优先 | TDD；业务逻辑覆盖率 ≥90%、整体 ≥80%；天气/地图/LLM 一律 mock/fake；依赖注入暴露边界 | ✅ |
| 三、可维护性 | LangGraph 状态机按节点单一职责；YAGNI；单文件 ~500 行上限；DRY | ✅ |
| 四、契约与集成测试 | REST API 与 JSONL 事件格式以契约测试锁定；集成测试覆盖存储/天气/地图边界 | ✅ |
| 五、可观测性与文档 | 结构化 JSON 日志；异常显式传播不吞；公共接口 docstring；日志不含密钥与 PII | ✅ |
| 技术约束 | Python ≥3.13 + uv；第三方依赖（langchain/fastapi/react）为显式需求，已评审必要性；密钥走环境变量 | ✅ |

**结论**: 无原则违规。新增第三方依赖均为用户显式指定的功能需求，符合"新增第三方
依赖须说明必要性"的约束。

## Project Structure

### Documentation (this feature)

```text
specs/001-multi-turn-itinerary-planner/
├── plan.md              # 本文件（/speckit-plan 输出）
├── research.md          # Phase 0 输出（技术选型与决策）
├── data-model.md        # Phase 1 输出（领域模型）
├── quickstart.md        # Phase 1 输出（端到端验证指南）
├── contracts/           # Phase 1 输出（接口契约）
│   ├── api.md           # 后端 HTTP API 契约
│   └── events.md        # JSONL 事件记录契约
└── tasks.md             # Phase 2 输出（/speckit-tasks 生成，本命令不创建）
```

### Source Code (repository root)

```text
src/travel_assistant_speckit/
├── __init__.py          # 包入口：main()
├── models/              # pydantic 领域模型（Itinerary/Activity/Preference/…）
├── agents/              # LangGraph 状态机与节点（收集/生成/修改/保存）
├── services/            # 外部服务适配（weather/wttr.in、map/高德、llm）
├── api/                 # FastAPI 应用与路由
└── storage/             # JSONL 对话持久化读写

tests/
├── contract/            # API 与事件契约测试
├── integration/         # 存储/天气/地图边界集成测试
└── unit/                # 业务逻辑单元测试

frontend/
├── src/
│   ├── components/      # 聊天流、行程卡片、地图占位
│   ├── pages/           # 主对话页
│   └── services/        # 后端 API 客户端
└── tests/               # Vitest + RTL

data/                    # 运行时 JSONL 对话文件（gitignore）
```

**Structure Decision**: 采用"Web 应用（Option 2）"结构，但保留仓库根目录既有的
`src/travel_assistant_speckit/` 作为 Python 后端包（复用根 `pyproject.toml` + uv），
新增 `frontend/` 承载 React 前端。既有的 `main()` 占位函数将保留为包入口。

## Complexity Tracking

无需要豁免的复杂度违规。第三方依赖均为用户显式指定的核心功能所需。