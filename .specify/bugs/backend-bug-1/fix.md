# Bug Fix: 后端 Agent 被「固定 4 问门禁」锁死，模型自主性被削弱

- **Slug**: backend-bug-1
- **Fixed**: 2026-12-06
- **Assessment**: ./assessment.md
- **Status**: applied

## Summary

按评估的 Preferred 方案改写系统提示词为「草稿优先 + 最多一次最具信息增益的追问」，并把此前被丢弃的 `POST /conversations` 三项结构化首参注入 Agent 上下文，让 LLM 能够自发判断「直接出草稿 / 单点追问」，而不是发给用户固定四条前置问卷来看齐。

## Changes

| File | Change | Notes |
|------|--------|-------|
| `backend/src/agent/system-prompt.ts` | rewrite | 「先澄清再生成」→「可合理补足时直接给草稿且显式标注假设；不可解歧义时确定唯一最有信息增益的一问并附默认值」；并把 adjustment 路径合入同一决策树 |
| `backend/src/agent/context.ts` | added | 新增 `TripSeed` / `normalizeTripSeed(body)` / `buildTripSeedContext(seed)`：用 JSON 渲染、避免把首参误当问卷 |
| `backend/src/agent/agent.ts` | modified | `TravelAgentOptions.tripSeed`；`createTravelAgent` 注入 `buildTripSeedContext` |
| `backend/src/app.ts` | modified | `createAgent` 透传 `tripSeed` |
| `backend/src/api/routes.ts` | modified | `POST /conversations`：把 `destination/days/budget/…` 经 `normalizeTripSeed` 传入 `createAgent` |
| `backend/tests/unit/system-prompt.test.ts` | added | 断言 system-prompt 含「草稿」「最具信息增益」「不可解或不可合理补足」语义，且不再要求「必须等 4 问全齐」 |
| `backend/tests/integration/clarification.test.ts` | added | 两条分支：`有 destination+days → 直接下发 itinerary`，`真不可解（如「江浙沪」）→ 只问 city 不返回 itinerary` |
| `backend/tests/integration/conversation-bootstrap.test.ts` | added | supertest + faux 捕获 `TranscriptContext`，使用「奥斯陆/5/98765」独特值断言 system 注入是**请求首参**而非示例文本；缺省 body 仍能建会话 |
| `backend/package.json` | modified | 加 `devDeps: supertest / @types/supertest`（路由级集成） |

## Diff Highlights

决策树关键节选（`system-prompt.ts`）：

```
## 决策树（每轮开始时先做一次）
- 已有 destination 与 days：直接生成一版草稿并输出 itinerary 围栏 JSON。
- 缺 destination 或 days、但可以做出明确且唯一合理的默认假设：生成草稿并显式标注假设。
- 多个候选语义并存或冲突：只挑一个最具信息增益的问题追问，简短给出默认值便于继续。
- 调整请求：直接改完再返回完整更新版 itinerary；不要重新走「澄清 → 4 问」问卷。
```

结构首参注入（`context.ts`）：

```ts
const content = [
  "用户本次已经结构化给出的旅行需求…不要发起固定四问问卷。",
  JSON.stringify(payload, null, 2),
].join("\n");
return { role: "system", content, timestamp: Date.now() };
```

## Tests Added or Updated

- `backend/tests/unit/system-prompt.test.ts::给出显式的草稿导向与最佳信息增益追问` — 守护系统提示词不再退化为「4 问门禁」
- `backend/tests/integration/clarification.test.ts::模型给出草稿 → 立即发出 itinerary` — 认证「部分答案即给草稿」行为
- `backend/tests/integration/clarification.test.ts::真不可解歧义 → 只挑一个追问，不硬塞围栏` — 保障仍然支持真正需要澄清的场景
- `backend/tests/integration/conversation-bootstrap.test.ts::destination/days/budget 作为 system 上下文出现在首轮请求` — 守住结构首参注入路径，避免「示例北京/3000」造成假绿

## Local Verification

- `npx vitest run` → **34 passed (11 files)**
- `npx tsc -p tsconfig.json --noEmit` → 通过
- 真实 DeepSeek 冒烟（首轮：「周末两天想放松下，杭州周边」）：**未发起 4 问**，直接给出 `destination=杭州 / days=2 / budget.amount=1500（假设）`、`16` 项覆盖四类的草稿 itinerary、明文标注「假设预算 ¥1500，不含往返」与默认「以杭州为中心可切换嘉湖绍」等
- 真实耗时 10.24s；`done.itineraryId` 已写落盘，可见文本未含围栏

## Deviations from Assessment

- 评估中提出的 `normalizeTripSeed` 文本渲染原本以行内 `- days: 5` 形态输出；集成断言按 JSON 字段读取。最终把 seed 渲染改为 JSON（src/agent/context.ts `buildTripSeedContext`），更明确、便于人工调试也更容易被脚本断言验证。
- 测试文件而是误写 `clarificatio.test.ts` 立即重命名 `clarification.test.ts`；无需运行时优化。
- 引入 `supertest` + `@types/supertest` 用于路由级测试（评估未点名，但属同类 devDep，为了「在 faux 上下文验证首参注入」起见必须）。`_functionality not requested by user`：通过 devDeps，未扩展运行时依赖。

## Follow-ups

- 前端可在 itinerary 卡片顶部展示一个「使用 X 为默认 / 假设预算 ¥xxx」的小标签建议（基于首轮自然语言文本），更直接支持草稿态度
- `runTurn` 中可保存「假设 intents」到 `Itinerary.preferences` 供跨会话复用（计划已在 `follow-ups` 列表中，之前不动以缩变更尺寸）
