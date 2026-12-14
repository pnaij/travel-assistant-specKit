# Implementation Plan: 侧边栏布局与生成交互（多视图导航修复 · Rev 2）

**Branch**: `004-multi-page-navigation` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-multi-page-navigation/spec.md`（Rev 2：左侧边栏 + 思考中 + 可打断）

## Summary

把当前单页应用（「修改密码」「用户管理」以内联区块插入主页导致内容重叠）重构为「应用内多视图 + 左侧边栏」：引入**统一视图状态**与**左侧边栏**（页面切换、会话列表、底部账户操作），将「修改密码」「用户管理」迁出为独立视图，新增「我的行程」列表与「行程详情」视图；并补齐生成过程的**「思考中」指示**与**可打断**能力。

后端仅两处实质改动：①行程列表摘要的非敏感 `days` 富化（**已在工作区实现**）；②消息 SSE 路由接入中断（监听断连 → `Agent.abort()`），停止本轮的 Pi Agent 运行（FR-011）。前端复用已存在的 `listItineraries()` 并接线到列表/详情页。

## Technical Context

**Language/Version**: TypeScript（后端严格类型 + 前端 React 18）；Node ≥ 22.19

**Primary Dependencies**: React 18 + Tailwind 4 + shadcn/ui（前端）；Express 5 + Pi agent core（后端，`@earendil-works/pi-agent-core`）；Vitest（两端）

**Storage**: 后端本地加密文件存储 `EncryptedStore`（AES-GCM）；会话用 `ConversationStore`；本功能无新增存储形态

**Testing**: Vitest —— 前端 `src/**/*.test.tsx`、后端 `backend/tests/**`

**Target Platform**: Web 浏览器（前端 SPA + 后端常驻 API 服务）

**Project Type**: Web application（frontend + backend）

**Performance Goals**: 视图切换即时（<100ms）；行程列表加载无感知；打断后约 1 秒内停止输出（SC-002）

**中断能力**: 前端 `AbortController`/`AbortSignal`；后端复用 Pi `Agent.abort()` / 逐-run `agent.signal`（宪法 I 官方通道，不 fork）

**Constraints**: 宪法 IV——目的地等位置数据不得明文落盘 / 出现在明文索引或列表响应；宪法 II 全 TypeScript 严格类型；宪法 V 关键路径（隐私、中断）补齐自动化测试

**Scale/Scope**: 小规模单实例；前端约 5 个视图 + 1 个侧边栏组件 + 生成阶段状态；后端 1 处浮游字段（已实现）+ 1 处中断接线

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原则 | 结论 | 说明 |
|------|------|------|
| I. Pi-First | ✅ 通过 | 不触碰 Agent 循环/工具；中断复用 Pi `Agent.abort()` 官方通道；仅富化行程列表摘要字段，复用既有 `ItineraryService`/`EncryptedStore` |
| II. TypeScript Everywhere | ✅ 通过 | 前后端均 TS；`GenerationPhase`/`AbortSignal`/`days` 字段同步更新后端 `ItineraryIndexEntry`/`ItineraryService.list` 与前端 `ItinerarySummary` 类型 |
| III. Resilient External I/O | ✅ 通过（不触发） | 不新增外部 HTTP/RPC；中断为本地断连 → 本地 Agent 中止，不涉及出站调用 |
| IV. Privacy-at-Rest | ✅ 通过（显式约束） | 列表摘要**仅**非敏感 `days`；禁止 `destination`/位置明文化；会话侧边栏列表仅日期。需测试断言列表响应不含 destination |
| V. Verification | ✅ 通过 | 后端补 `runTurn` 中止路径单测、列表/索引隐私断言；前端补 Sidebar（含角色控权）、思考中、打断、列表/详情组件测试 |

无需要额外论证的违规，`Complexity Tracking` 留空。

**Post-Phase 1 复核**：data-model/contracts 设计未引入外部出站、未新增明文敏感字段、未 fork Pi 循环；本表 5 条原则结论不变，仍全部通过。

## Project Structure

### Documentation (this feature)

```text
specs/004-multi-page-navigation/
├── plan.md              # 本文件
├── research.md          # Phase 0 输出（R1–R10）
├── data-model.md        # Phase 1 输出
├── quickstart.md        # Phase 1 输出
├── contracts/           # Phase 1 输出
│   ├── itinerary-api.md
│   ├── frontend-views.md
│   └── chat-streaming.md   # Rev 2 新增：SSE + 打断语义
└── tasks.md             # Phase 2 输出（/speckit-tasks，非本命令产生）
```

### Source Code (repository root)

```text
frontend/
├── src/
│   ├── App.tsx                        # 改：两栏布局（侧边栏 + 主内容）；会话列表/选中态提升至此
│   ├── auth.tsx                       # 既有复用
│   ├── types.ts                       # 改：已有 days?；新增 GenerationPhase
│   ├── components/
│   │   ├── Chat.tsx                   # 改：phase（思考中/打断）替代 busy 布尔
│   │   ├── SessionList.tsx            # 改：供侧边栏使用（列表 + 新建会话）
│   │   ├── ItineraryView.tsx          # 既有复用
│   │   ├── auth/ChangePassword.tsx    # 复用（作独立视图）
│   │   ├── auth/Login.tsx             # 既有复用
│   │   ├── admin/UserAdmin.tsx        # 复用（作独立视图、窄屏响应式）
│   │   └── nav/
│   │       └── Sidebar.tsx            # 改：由顶部 Nav 升级为左侧边栏（品牌/导航/会话列表/底部操作）
│   ├── views/                         # 既有 + 微调
│   │   ├── ChatView.tsx               # 改：消费 App 下发选中态；phase + AbortController 打断
│   │   ├── ItinerariesView.tsx        # 既有（列表页）
│   │   └── ItineraryDetailView.tsx    # 既有（复用 ItineraryView）
│   └── services/api.ts                # 改：sendMessage 接受 AbortSignal
└── src/**/*.test.tsx                  # 增/改：Sidebar、思考中、打断、列表/详情测试

backend/
├── src/
│   ├── api/routes.ts                  # 改：消息 SSE 路由监听断连 → agent.abort()；写入对断开 no-op
│   ├── services/itinerary/itinerary.service.ts  # 改：runTurn 增加中止感知（中止不落盘/不报错）
│   ├── storage/encrypted-store.ts     # 改（已实现）：ItineraryIndexEntry 增 days?
│   └── agent/agent.ts                 # 既有复用（Agent.abort 由 pi-agent-core 提供）
└── tests/
    ├── unit/storage.test.ts           # 已有：索引不含明文 destination、含 days
    ├── unit/...                       # 增：runTurn 中止路径（aborted 后不发 done/error、不落盘）
    └── integration/...                # 增/已有：list 摘要断言
```

**Structure Decision**: 前端新增 `Sidebar` 组件并提升会话列表/选中态至 `App`；以**视图状态枚举**（非 URL 路由）组织页面（见 research R1）；新增 `GenerationPhase` 状态机驱动「思考中/打断」（R3/R4/R5）。后端仅动断连中断接线与 `runTurn` 中止感知。

## Complexity Tracking

> 无 Constitution Check 违规，无需论证。