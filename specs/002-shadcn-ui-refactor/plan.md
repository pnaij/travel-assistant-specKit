# Implementation Plan: 前端展示层 shadcn/ui 重构

**Branch**: `002-shadcn-ui-refactor` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-shadcn-ui-refactor/spec.md`

## Summary

在保持后端接口与数据契约完全不变、且仅做「视觉皮肤」的前提下，把现有 React + Vite + TypeScript 前端的手写 CSS（`styles.css`）替换为 Tailwind CSS + shadcn/ui，统一所有按钮、输入框、表格、卡片与页面布局的视觉风格，并补齐浅色/深色手动切换。功能与交互行为逐项对等（生成行程、流式展示、Markdown 安全渲染、行程卡片收起/展开与二次确认删除、继续调整）；桌面优先，约 768px 窄窗不横向溢出。

## Technical Context

**Language/Version**: TypeScript（strict），React 18.3

**Primary Dependencies**: Vite 5、Tailwind CSS 4、shadcn/ui（Radix 原语 + CVA + `cn()` 工具）、lucide-react（图标）、`@tailwindcss/typography`（Markdown prose）、react-markdown + remark-gfm（既有，保留）

**Storage**: 无（纯前端展示层不持久化业务数据；仅主题偏好写入 localStorage，非敏感）

**Testing**: Vitest + React Testing Library（既有，保留作为行为对等回归基线，并扩展主题切换用例）；`tsc --noEmit` 与 `vite build` 作为质量门

**Target Platform**: 桌面浏览器优先；约 768px 窄窗不横向溢出（手机端 375px 非硬指标）

**Project Type**: web-app（前端；与既有 web-service 后端分离，仅经 `/api` 交互）

**Performance Goals**: 首屏渲染与「发送消息 → 流式回复开始」的体感不慢于重构前，无因新增依赖造成的可感知退化

**Constraints**: 仅视觉皮肤——保留单列信息流与区域顺序，不新增导航/面板；后端契约零变更（FR-002）；Markdown 安全渲染（FR-007）；浅色 + 深色手动切换、默认浅色（FR-011）

**Scale/Scope**: 重构既有 5 个前端源文件（App/Chat/ItineraryView/MessageBody/api）与 `styles.css`，新增 `components/ui/`、`lib/utils.ts`、`index.css`、主题提供器；功能范围=既有一屏

## Constitution Check

*GATE: Phase 0 前检查通过；Phase 1 设计后复检亦通过*

- [x] **I. Pi 底座优先**：不适用——本次仅前端展示层，不触碰后端 Agent/Pi 运行时与工具装配。
- [x] **II. TypeScript 贯穿**：前端继续保持 TypeScript strict；shadcn 组件与新增主题提供器均强类型，无裸 JavaScript 长期产物。
- [x] **III. 外部 IO 韧性**：不适用——不新增外部调用；既有 `api.ts` 的 fetch/SSE 逻辑保持不变（FR-002），不改变任何请求/响应字段与错误语义。
- [x] **IV. 隐私不落明文**：前端不落任何行程/位置等隐私数据（均为内存态）；主题偏好属非敏感；助手文本经 react-markdown 渲染、不注入可执行 HTML / 脚本（FR-007）。
- [x] **V. 可验证性**：保留 `tsc --noEmit`、`vite build`、`vitest run` 三道门；新增主题切换与关键可访问性（aria/角色）测试，保证「对等」可回归验证。

无违规项。

## Project Structure

### Documentation (this feature)

```text
specs/002-shadcn-ui-refactor/
├── plan.md              # 本文件（/speckit-plan 输出）
├── research.md          # Phase 0 输出
├── data-model.md        # Phase 1 输出
├── quickstart.md        # Phase 1 输出
├── contracts/           # Phase 1 输出（api.md、ui.md）
└── tasks.md             # Phase 2 输出（/speckit-tasks 生成，非本命令）
```

### Source Code (repository root)

```text
frontend/
├── index.html                    # 不变
├── vite.config.ts               # 增 @tailwindcss/vite 插件 + `@` 别名
├── tsconfig.json                # 增 `@/*` paths
├── package.json                 # 增 tailwind/shadcn/lucide/typography 依赖
└── src/
    ├── main.tsx                 # 引入 index.css（替代 styles.css）
    ├── App.tsx                  # 行为不变，布局改用 Tailwind + 头部加入主题切换
    ├── types.ts                 # 不变（FR-002）
    ├── index.css                # Tailwind v4 + shadcn 主题变量（替代 styles.css）
    ├── lib/utils.ts             # cn() 工具（shadcn 约定）
    ├── components/
    │   ├── ui/                  # shadcn/ui 组件：button/input/card/table/badge 等
    │   ├── theme-provider.tsx   # .dark class 切换 + localStorage
    │   ├── theme-toggle.tsx     # 头部明暗切换按钮（lucide Sun/Moon）
    │   ├── Chat.tsx             # Input + Button 重构
    │   ├── ItineraryView.tsx    # Card + Table + Button 重构，保留 aria/角色
    │   └── MessageBody.tsx      # react-markdown + prose，行为不变
    └── services/api.ts          # 不变（FR-002）
```

**Structure Decision**: 采用单前端 web-app 结构，保留既有 `src/components`、`src/services`、`src/types` 布局；新增 `src/components/ui`（shadcn 生成物）、`src/lib`（`cn()`）、`src/index.css` 与主题提供器/切换组件；`styles.css` 由 `index.css` 取代后移除。

## Complexity Tracking

（无宪法违规，无需记录。）