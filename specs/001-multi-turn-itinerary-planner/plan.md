# Implementation Plan: 多轮对话行程规划助手

**Branch**: `001-multi-turn-itinerary-planner` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-multi-turn-itinerary-planner/spec.md`

## Summary

实现一个通过多轮文本对话规划行程的旅行助手。用户在 Web 前端与助手对话，助手基
于 LangGraph 编排 + LLM 逐步收集目的地/日期/人数/偏好，生成并迭代行程草稿，并
支持保存、查看与导出。后端采用 Python + LangChain/LangGraph，天气数据来自
和风天气（QWeather），地图使用高德，对话以 JSONL 持久化；前端采用 React。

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

**Constraints**: 外部服务（和风天气、高德、LLM）失败必须可降级且不向用户暴露原始错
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
│   ├── events.md        # JSONL 事件记录契约
│   ├── ui.md            # 前端组件与设计系统契约
│   └── agent.md         # Agent 决策与工具契约（LLM ↔ 代码）
└── tasks.md             # Phase 2 输出（/speckit-tasks 生成，本命令不创建）
```

### Source Code (repository root)

```text
src/travel_assistant_speckit/
├── __init__.py          # 包入口：main()
├── models/              # pydantic 领域模型（Itinerary/Activity/Preference/…）
├── agents/              # LangGraph 状态机与节点（收集/生成/修改/保存）
├── services/            # 外部服务适配（weather/和风天气、map/高德、llm）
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

---

# 前端优化计划

本节针对当前前端「可运行但不可用」的状态，给出视觉、交互与架构的优化方案。技术选
型与设计 token 详见 [research.md](./research.md#r9-前端视觉设计系统-design-token) 与
[contracts/ui.md](./contracts/ui.md)。

## 现状问题

当前前端为最小可用实现，`index.css` 仅 15 行、无设计系统、无状态反馈。主要问题：

1. **P-1 无视觉设计系统**：全页白底黑字 + 系统默认按钮，无色彩、字号、间距、圆角
   与阴影层级，视觉上未经设计。
2. **P-2 消息气泡无区分**：`ChatThread` 将角色渲染为纯文本 `<strong>你/助手</strong>`
   + `<p>`，无气泡、无左右对齐，长对话难以扫读。
3. **P-3 行程卡片不可读**：`ItineraryView` 把每日活动渲染为行内 `<span>` 用空格连
   接，缺少起止时间、类型、住宿与备注的结构化呈现，无法看出「哪天去、去哪、住哪」。
4. **P-4 无加载/错误/空状态**：发送后按钮不置灰、无加载指示（LLM 需数秒）；`api.ts`
   的 `request` 抛错后无 UI 捕获，异步处理产生未处理的 Promise rejection；首页无空
   状态引导。
5. **P-5 交互粗糙**：导出反馈用 `window.alert`；消息区不自动滚动到底部；`alert` 阻
   塞且样式不可控。
6. **P-6 非移动优先**：旅行场景以手机为主，但当前布局固定 720px 上限、无断点，窄
   屏下输入区与行程卡体验差。

## 优化目标

| 目标 | 对应问题 | 关联成功标准 |
|------|----------|--------------|
| 建立可复用的设计 token 与组件风格 | P-1 | SC-002（首次可用） |
| 消息气泡清晰区分角色并自动滚动 | P-2 | SC-002 |
| 行程以「天」卡片 + 时间线结构化呈现 | P-3 | SC-001 / SC-005 |
| 覆盖加载、错误、空状态与保存/导出反馈 | P-4 / P-5 | SC-002 / SC-003 |
| 移动优先、桌面两栏的响应式布局 | P-6 | SC-002 |

## 设计方向

- 移动优先单列：聊天流 + 底部吸底输入框；桌面（≥768px）改为「左侧对话、右侧行程
  卡」两栏，行程卡常驻可滚动。
- 视觉基调克制、可扫读：充足留白、清晰层级。主色用旅行主题色（teal 系），正文用
  系统字体栈保证中文渲染。
- 助手消息左对齐浅色气泡，用户消息右对齐主色气泡；行程按「天」组件化，活动项带类
  型图标（景点/餐饮/交通/住宿用内联 SVG，不引图标库）。
- 动效克制且尊重 `prefers-reduced-motion`；关键反馈用轻量 toast，不用 `window.alert`。

## 技术选型

| 方面 | 决策 | 理由 |
|------|------|------|
| 样式 | CSS Modules + CSS 自定义属性（design token） | 零新增运行时依赖，符合章程「默认最小依赖」与 YAGNI |
| 图标 | 内联 SVG | 不引图标库 |
| 渲染 | 行程用结构化组件；助手自由文本 `white-space: pre-line` | 行程已是 JSON，组件渲染更可读、可访问、可测试 |
| 通信 | v1 保持 REST 同步返回，不引流式 | 与后端契约一致，流式延后 |

## 前端 Constitution Check

| 章程原则 | 前端落地方案 | 状态 |
|----------|--------------|------|
| 一、代码质量 | ESLint + `tsc --noEmit`；组件单一职责；Props 完整类型、无 `any` | ✅ |
| 二、可测试性 | 表现组件与容器分离；关键交互经 Vitest + RTL 覆盖；API 可 mock | ✅ |
| 三、可维护性 | CSS Modules 作用域隔离；组件按职责拆分；不引不必要的 UI 库 | ✅ |
| 四、契约与集成 | API 类型对齐 [contracts/api.md](./contracts/api.md)，新增 [contracts/ui.md](./contracts/ui.md) 锁定组件契约 | ✅ |
| 五、可观测性 | 前端错误统一捕获并映射为可读提示；不记录 PII | ✅ |

## 组件与信息架构

```text
frontend/src/
├── components/
│   ├── ChatThread.tsx        # 消息列表 + 自动滚动 + 空状态
│   ├── MessageBubble.tsx     # 单条消息气泡（角色区分）
│   ├── ItineraryView.tsx     # 行程总览（目的地/日期/天数/人数）
│   ├── DayPlanCard.tsx       # 单日卡片（时间线 + 活动 + 住宿）
│   ├── ActivityItem.tsx      # 活动项（类型图标 + 时间 + 备注）
│   ├── ItineraryActions.tsx  # 保存 / 导出按钮 + 反馈
│   ├── Composer.tsx          # 输入框 + 发送 + 加载态
│   ├── Toast.tsx             # 轻量反馈
│   └── EmptyState.tsx        # 空状态
├── pages/ConversationPage.tsx # 状态编排 + 错误处理
├── services/api.ts            # API 客户端 + 类型（保持）
└── styles/tokens.css          # 设计 token（色彩/字号/间距/圆角/阴影）
```

## 验收标准

- 手机（约 375px）与桌面宽度下页面无横向滚动，输入框与行程卡可用。
- 发送消息后立即出现加载指示、按钮置灰；助手回复后自动滚动到底部。
- 生成行程后，行程卡按「天」展示每项活动的时间、类型与住宿，不再出现连续行内文本。
- 保存/导出成功与失败均有非 `alert` 的可读反馈；导出提供复制与下载两种方式。
- 断开后端时发送出现可读错误提示，而非空白或未捕获异常。
- `npm run lint`、`tsc --noEmit`、`npm test` 全部通过；组件测试覆盖发送禁用、自动
  滚动、空状态与错误态。

---

# 后端 Agent 重构计划（model-centered）

**目标**：让后端真正体现 agent 能力——模型是唯一决策者与用户可见文本的唯一来源，代码只
做持久化、schema 校验、外部工具与确定性护栏。消除 `clarify`/`off_topic`/`save`/行程摘
要的硬编码话术，并接线 `DEEPSEEK_BASE_URL`。

## 现状问题

| 编号 | 问题 | 位置 |
|------|------|------|
| A-1 | `clarify` 追问是硬编码模板句 | `graph.py:_clarify` |
| A-2 | `off_topic` 拦截是硬编码句 | `graph.py:_off_topic` |
| A-3 | `save` 确认是硬编码句 | `save.py:save_node` |
| A-4 | 行程摘要由 `summarize_itinerary` 模板拼接 | `graph.py:summarize_itinerary` |
| A-5 | 意图路由 `_route` 是确定性分支（意图+缺失+冲突） | `graph.py:_route` |
| A-6 | `DEEPSEEK_BASE_URL` 已配置但未接线 | `llm.py:build_llm` |
| A-7 | 天气/地图在 `generate` 内联调用，未作为 agent 工具 | `graph.py:_generate` |

## 目标架构

单轮一条 LangGraph 流水线：一个模型决策点 + 一条确定性护栏。

```text
START → decide(LLM) → validate(确定性护栏) ─┬─ ask      → END（reply 已是模型文案）
                                            ├─ generate → generate(LLM) + 工具 → END
                                            ├─ revise   → revise(LLM) → END
                                            └─ save     → save(持久化) → END
```

- **decide（LLM）**：读全量状态（facts + 当前 itinerary + 最近若干轮对话），一次输出结
  构化 `{action, reply, slots}`。`reply` 是展示给用户、由模型写的自然语言；
  `action ∈ {ask, generate, revise, save, off_topic}`；`slots` 是本体更新的字段。
- **validate（代码）**：唯一允许否决模型决策的地方。合并 `slots` 到 facts，校验 FR-003
  （关键项缺失）、FR-004（矛盾）、FR-009（越界）。仅当模型决策违反硬约束时才否决并给
  出确定性纠正文案；平时「放行」、不参与正常话术。
- **generate（LLM）**：结构化输出行程 + 模型自己写的摘要 `reply`；天气/地图作为工具在
  生成前查询、作为事实注入（A-7），失败无损降级（FR-012）。
- **revise（LLM）**：结构化输出新行程 + 自然 `diff`（现有能力，保持）。
- **save（代码持久化）**：确认话术由 `decide` 的模型 `reply` 承载，`save` 节点只做持久化
  与状态置 `saved`。

## 关键决策（详见 research.md R14–R19）

- **R14**：`decide + 确定性 validate` 护栏替代 `_extract + 硬编码 _route/_clarify/_off_topic`。
- **R15**：结构化输出沿用 JSON-over-chat（已有 `extract_json_object`）为兼容基线，可选
  升级 `bind_tools`/`with_structured_output`。
- **R16**：护栏是 FR-003/004/009 与 SC-004「100% 追溯」的保证，模型文案仅在非冲突路径生效。
- **R17**：`decide`/`generate`/`revise` 注入全量状态 + 有界历史窗口，避免无界 token 增长。
- **R18**：接线 `DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`，密钥仍仅经环境变量。
- **R19**：天气/地图作为 agent 工具暴露（代码产出事实，模型产出措辞）。

## 前端影响

无新增前端字段。`sendMessage` 仍返回 `{message, itinerary}`；`message.content` 现在总是
模型自然文案。前端 [contracts/ui.md](./contracts/ui.md) 与 API 契约不变。

## Constitution Check（后端 agent 部分）

| 章程原则 | 落地方案 | 状态 |
|----------|----------|------|
| 一、代码质量 | decide/validate/generate/revise/save 各节点单一职责；`ruff`+`mypy --strict` | ✅ |
| 二、可测试性 | decide/revise 用 FakeLLM 断言结构化输出与文案非空；validate 护栏单测覆盖 FR-003/004/009 | ✅ |
| 三、可维护性 | 护栏集中在一个 validate 节点；话术全部收敛到模型；YAGNI（不引入完整 ReAct loop） | ✅ |
| 四、契约与集成 | 新增 `contracts/agent.md` 锁定 decide 输出 schema 与工具契约；集成测试覆盖护栏+服务降级 | ✅ |
| 五、可观测性 | 日志记录 action 决策与护栏触发，不记正文 PII | ✅ |

## 验收标准（后端 agent）

- 发送「我计划去东京玩 5 天」→ 模型给出自然追问（非固定句式），且仍命中 FR-003 缺失追
  问（护栏兜底）。
- 追问 / 闲聊 / 保存确认均无固定模板句，回复措辞随上下文变化。
- 先说「5 天」后说「7 天」→ 100% 触发矛盾澄清（FR-004 / SC-004，护栏保证）。
- 缺关键信息时模型尝试 generate → validate 强制转 ask（SC-004 100%）。
- `DEEPSEEK_BASE_URL` 生效：改指向后请求打向该地址（服务端日志 / 抓包核对）。
- `uv run ruff check . && uv run mypy src && uv run pytest --cov --cov-fail-under=80` 全绿；
  新增 agent 行为单测与集成测试。