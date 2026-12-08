# Research & Decisions

Phase 0 输出：解决 Technical Context 中的技术选型与关键设计点。

## R1: Tailwind 版本与 shadcn/ui 接入方式

- **Decision**: Tailwind CSS **v4** + `@tailwindcss/vite` 插件 + shadcn/ui CLI（`components.json`，style 取 `new-york`，baseColor 取中性色）。`vite.config.ts` 增 `@tailwindcss/vite` 插件与 `resolve.alias`（`@` → `src`），`tsconfig.json` 增 `@/*` paths；主题由 `src/index.css` 的 `@import "tailwindcss"` + `:root`/`.dark` CSS 变量承载。
- **Rationale**: v4 为当前稳定版（CSS-first，去 PostCSS 与 `tailwind.config.js`），shadcn 的 CLI 与组件已全面对齐 v4，与 Vite 5.4 兼容；用官方 CLI 初始化保证组件与主题变量正确生成，避免手抄漂移。
- **Alternatives considered**: (a) Tailwind v3 + PostCSS/`tailwind.config.js`——生态成熟但配置更重，shadcn 新组件已转向 v4，弃；(b) 不用 shadcn、手写组件——违背用户「用 shadcn/ui 统一」的明确要求。

## R2: 浅色/深色主题切换

- **Decision**: 轻量类切换方案——`<html>` 上切换 `.dark` class，偏好写入 `localStorage`，默认浅色；一个 `ThemeProvider`（React Context）负责初始化与读写，头部一个 `Button(variant=ghost, size=icon)`（lucide `Sun`/`Moon`）触发切换。不引入 `next-themes`。
- **Rationale**: 需求是「手动切换、默认浅色」，无需系统偏好自动探测或 SSR 处理，自建 20 行内即可，少一个依赖。
- **Alternatives considered**: `next-themes`——标准方案但主要价值在系统偏好/防闪烁/SSR，超出本需求。

## R3: 现有 UI → shadcn/ui 组件映射

- **Decision**:

  | 现有 | 重构后 |
  |------|--------|
  | 发送/生成中按钮 | `<Button>`（default，含 disabled 态） |
  | 收起/展开、取消 | `<Button>`（outline/ghost） |
  | 删除/确认删除 | `<Button>`（destructive） |
  | 需求输入框 | `<Input>` |
  | 行程卡片容器 | `<Card>`（CardHeader/CardTitle/CardContent） |
  | 按天行程表格 | `<Table>`（Header/Body/Row/Head/Cell） |
  | 预算/跨城交通文字 | 文本（必要时 `<Badge>`） |
  | 图标 | lucide-react |
  | Markdown 正文 | `@tailwindcss/typography` `prose` |

- **Rationale**: 用 shadcn 原语统一控件外观与状态（focus/hover/disabled），同时以显式文本作为按钮可访问名，保留既有角色/aria 契约（见 R5），实现「视觉皮肤 + 行为对等」。
- **Alternatives considered**: 全用 Tailwind 原始 class 自搭控件——工作量大且样式不统一，违背统一组件体系目标。

## R4: Markdown 渲染样式

- **Decision**: 保留 `react-markdown` + `remark-gfm`（不做 raw HTML 渲染，维持 XSS 安全）；正文样式改用 `@tailwindcss/typography` 的 `prose`（含 `.dark` 下对应变体）统一渲染，删除 `styles.css` 中手写 `.markdown-body` 整段。
- **Rationale**: `prose` 原生覆盖 h/p/ul/ol/li/code/pre/table 且自适应明暗与间距，质量与可维护性都优于手写；`remark-gfm` 保证表格/列表/GitHub 语法解析不变。
- **Alternatives considered**: (a) 保留手写 markdown CSS——与新 Tailwind 体系割裂，弃；(b) 手写一组 Tailwind `@layer components` markdown 类——重复造轮子且易漏态。

## R5: 既有测试的兼容性（行为对等回归基线）

- **Decision**: 复用既有 `ItineraryView.test.tsx`、`MessageBody.test.tsx` 作为「功能对等」的回归护栏，保持其断言的 UI 契约不变：按钮可访问名（收起行程/展开行程/删除行程/确认删除/取消）、`aria-expanded`/`aria-label`、`<table>` 真实表格结构、Markdown 输出的 DOM 形状（strong/ul/code/h2/过滤 script）。新增 `theme-toggle` 用例。
- **Rationale**: 现有测试按 `getByRole`/文本/aria/`querySelector` 断言，与视觉重绘解耦；只要组件保留这些可访问性契约，绝大多数用例原位通过，直接证明「只换了皮肤、没换行为」（宪法 V）。
- **Alternatives considered**: 重写测试以适配新 DOM——会丢失「对等」的证明力，且无法证明无回归，弃。

## R6: 验证与质量门

- **Decision**: 三道门全绿为准入：`npm run build`（`tsc --noEmit` + `vite build`）与 `npm test`（`vitest run`）；辅以 quickstart 中的手动对等清单（流式、卡片、删除、主题、768px 无溢出）。仓库已有 `@playwright/test`，可选做明暗对比与窄窗冒烟抽检。
- **Rationale**: 满足宪法 V；类型 + 构建 + 单测是低成本、高覆盖、可持续的护栏；Playwright 作为可选增强用于视觉/布局烟测。
- **Alternatives considered**: 仅手工肉眼确认——无法持续保证对等不退化，被宪法 V 排除。