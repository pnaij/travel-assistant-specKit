# Implementation Plan: 旅行助手 Agent

**Branch**: `001-travel-assistant-agent` | **Date**: 2026-12-03 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-travel-assistant-agent/spec.md`

## Summary

构建一个单用户旅行助手：用户以文字描述目的地、天数、预算，系统自动生成含景点、酒店、交通、餐饮四类的行程，并根据反馈实时调整。后端为 TypeScript + Express，基于 Pi 通用 agent 运行时（`@earendil-works/pi-agent-core`）构建旅行 Agent（`Agent` + `AgentTool`），LLM 经 `@earendil-works/pi-ai` 接 DeepSeek；前端为 React + Vite。行程与隐私数据加密落盘；所有外部调用（DeepSeek / 高德 / 和风天气）统一超时与重试。本地部署优先，预留上云能力。

## Technical Context

**Language/Version**: TypeScript（strict），Node.js >= 22.19（与 Pi 一致）

**Primary Dependencies**: Express（HTTP/SSE）、`@earendil-works/pi-agent-core`（通用 Agent 运行时：`Agent`/`AgentTool`）、`@earendil-works/pi-ai`（`createModels` + DeepSeek provider）、`@earendil-works/pi-schema`（工具参数 schema）、React 18 + Vite（前端）

**Storage**: 本地加密文件存储（每份行程一个 AES-256-GCM 密文文件 + 最小非敏感索引）；Pi 会话内存态（不将含隐私的对话明文落盘）

**Testing**: Vitest（单元 + 集成）、React Testing Library（前端）

**Target Platform**: macOS/Linux 本地 Node 服务；预留容器化以便后续上云

**Project Type**: web-service（backend）+ web-app（frontend），内嵌 agent

**Performance Goals**: 首 token 秒级返回；完整行程 ≤ 60s（SC-002）；反馈调整后更新 ≤ 30s（SC-004）

**Constraints**: 外部调用必须超时+重试（宪法 III）；行程/位置加密落盘（宪法 IV）；日志不得含明文隐私

**Scale/Scope**: 单用户 MVP；本地部署优先，上云后续完善

## Constitution Check

*GATE: Phase 0 前检查通过；Phase 1 设计后复检亦通过*

- [x] **I. Pi 底座优先**：后端 Agent 直接基于 `@earendil-works/pi-agent-core` 的 `Agent` 构建，不自建 Agent 循环；旅行能力（高德 POI/路线、和风天气）以 `AgentTool` 挂到 `agent.state.tools`；复用 `@earendil-works/pi-ai` 的模型/事件流与 `@earendil-works/pi-schema` 的参数 schema。参考（而非依赖）`pi-coding-agent` 对上述库的组合方式。
- [x] **II. TypeScript 贯穿**：后端、前端、工具与脚本均 TypeScript 且开启 strict；复用 Pi 的 `@earendil-works/*` 类型。
- [x] **III. 外部 IO 韧性**：统一 `HttpClient` 封装，为 DeepSeek / 高德 / 和风天气所有调用强制超时 + 指数退避重试（含抖动），区分可重试（超时/5xx/429）与不可重试（4xx）错误。
- [x] **IV. 隐私不落明文**：行程/位置 AES-256-GCM 加密后落盘；Pi 对话保持 `pi-agent-core` 内存态（`Agent` 默认不落盘）避免明文对话落盘；密钥经环境变量注入，缺失即报错不降级明文。
- [x] **V. 可验证性**：Vitest 覆盖超时/重试、加解密往返、密钥缺失、外部服务失败等路径。

无违规项。

## Project Structure

### Documentation (this feature)

```text
specs/001-travel-assistant-agent/
├── plan.md              # 本文件（/speckit-plan 输出）
├── research.md          # Phase 0 输出
├── data-model.md        # Phase 1 输出
├── quickstart.md        # Phase 1 输出
├── contracts/           # Phase 1 输出（api.md、tools.md）
└── tasks.md             # Phase 2 输出（/speckit-tasks 生成，非本命令）
```

### Source Code (repository root)

```text
backend/
├── src/
│   ├── agent/                 # Pi Agent：Agent 装配 + AgentTool 工具 + 系统提示词
│   │   ├── agent.ts
│   │   ├── system-prompt.ts
│   │   └── tools/             # 高德/和风的 AgentTool（pi-schema schema）
│   │       ├── attractions.tool.ts
│   │       ├── hotels.tool.ts
│   │       ├── restaurants.tool.ts
│   │       ├── transit.tool.ts
│   │       └── weather.tool.ts
│   ├── services/
│   │   ├── http/              # 超时 + 重试 http 客户端
│   │   ├── amap/              # 高德适配器
│   │   ├── qweather/          # 和风天气适配器
│   │   ├── llm/               # DeepSeek provider 装配
│   │   ├── crypto/            # AES-256-GCM 加解密
│   │   ├── itinerary/         # 行程编排 / 落盘 / 读取
│   │   └── logging.ts         # 隐私安全日志（脱敏，不输出明文 PII）
│   ├── storage/               # 加密文件存储 + 最小索引
│   ├── api/                   # Express 路由 + SSE
│   └── index.ts               # 入口：组装 Express + pi-agent-core Agent
└── tests/
    ├── unit/
    └── integration/

frontend/
├── src/
│   ├── components/            # 对话消息、行程渲染、反馈输入
│   ├── pages/
│   └── services/              # REST + SSE 客户端
└── tests/
```

**Structure Decision**: 采用「后端 + 前端」两层（web application 结构）；Pi Agent 内嵌于后端进程，前端仅经 REST/SSE 与后端交互。高德/和风/DeepSeek 作为后端服务适配器接入。

## Complexity Tracking

（无宪法违规，无需记录。）