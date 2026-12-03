# Bug Assessment: 前端泄露 ```itinerary 原始块 + 行程卡片锁定不更新

- **Slug**: frontend-bug-1
- **Created**: 2026-12-03
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: high

## Report (verbatim or summarized)

> 前端每一条输出都会带 ```itinerary 的原始数据内容，然后第一次生成行程卡片以后会锁定在前端不改变也不会消失

两个独立症状：

1. 每条助手输出里都带着 ```` ```itinerary ```` 围栏的原始 JSON 数据。
2. 第一次生成行程卡片后，卡片「锁定」：既不随后续调整改变，也不会消失。

## Symptom

- **症状 1（原文 JSON 泄露）**：助手回复的可读文本里直接出现了协议用的 ```` ```itinerary {…} ```` 原始 JSON，而不是仅渲染结构化行程卡片。结构化数据本应只通过 SSE 的 `itinerary` 事件下发。
- **症状 2（卡片锁定）**：前端 `itinerary` 状态只增不删，一旦被设置就不再清空；后续轮次即使没有产生行程（澄清/报错），或者开启新会话，旧卡片仍停留在页面上。

## Reproduction

1. 后端以真实 DeepSeek（或脚本化的 faux provider）生成一份行程。
2. 观察前端对话流：助手文本里出现 ```` ```itinerary ```` 原文 JSON 块（含 `destination/days/items` 等字段）。
3. 再次发送一轮「澄清问题」或「报错请求」（本轮不产出新行程 JSON），观察行程卡片仍停留在页面且内容不变。

## Suspected Code Paths

- `backend/src/services/itinerary/itinerary.service.ts:145-146` — `runTurn` 把每个 `text_delta` 原样 `emit({ type: "token", delta })`，未过滤围栏块，导致原始 JSON 经 SSE 流到前端。
- `backend/src/api/routes.ts:22-39` — `messageText` / `projectMessages` 返回完整助手文本，`GET /conversations/:id/messages` 历史里也包含围栏块。
- `backend/src/services/itinerary/itinerary.service.ts:35` — `extractItineraryJson` 只是「解析」围栏块，没有「从展示文本中剥离」，所以内部解析正确但展示侧未脱敏。
- `frontend/src/App.tsx:16` — `const [itinerary, setItinerary] = useState<Itinerary | null>(null)`，全程没有任何 `setItinerary(null)` 或按会话清空的逻辑。
- `frontend/src/App.tsx:36` — `onItinerary: (next) => setItinerary(next)` 只在收到 `itinerary` 事件时覆盖，缺省情况下永不更新/隐藏。
- `frontend/src/App.tsx:74` — `{itinerary ? <ItineraryView …/> : null}` 渲染条件只依赖「是否非空」，一旦非空即永久保留。

## Root Cause Hypothesis

**置信度：高。** 两个症状都来自「协议层数据与展示层数据未分离」：

1. 后端把「给模型/解析器用的结构化围栏块」与「给用户看的自然语言」混在同一条文本里，且在 SSE token 流与历史投影中都没有剥离围栏块；前端把整段文本当普通消息渲染，于是原文 JSON 直接暴露。
2. 前端把行程卡片建模为单一、永久的全局 `itinerary` 状态，缺少「当前轮次是否产出行程」的语义：既不在新一轮开始时清空，也不在 `done` 事件 `itineraryId` 为 `null` 时隐藏，导致卡片粘滞。

## Proposed Remediation

**Preferred**（两处配合修改，向后兼容）：

- **后端**：新增 `stripItineraryFence(text)` 帮助函数（复用与 `extractItineraryJson` 相同的围栏正则）。应用到两处展示路径：
  - `runTurn` 的 token 流：用一个小的「围栏状态机」在流式 `text_delta` 上过滤，进入 ```` ```itinerary ```` 围栏后停止转发 delta，闭合后再恢复，使协议块不出现在 `token` 事件里（内部仍保留完整文本供 `extractItineraryJson` 解析）。
  - `routes.ts` 的 `projectMessages` / `messageText`：历史投影 `GET /messages` 时剥离围栏块。
- **前端**（`frontend/src/App.tsx`）：为行程卡片引入生命周期语义：
  - 在开启一轮**新会话**（`conversationId` 为空、需要 `createConversation()`）时，先 `setItinerary(null)`。
  - 在 `onDone` 收到 `itineraryId === null`（本轮未产出行程）时清空卡片；仅在 `onItinerary` 有值时展示。
  - 保持当前会话内的调整（`itineraryId` 不变）正常覆盖更新。

**Alternatives**：

- **协议完全离带**：把结构化输出从文本里移除，改为由模型调用一个 `submit_itinerary` 工具（参数即行程 JSON），后端从工具结果构建 Itinerary。文本侧完全不含围栏块，最干净，但改动面更大（新增工具 + 改系统提示词 + 改解析来源）。
- **仅前端剥离**：在 `onToken`/落消息时用正则过滤围栏，改动最小，但流式过程中原文 JSON 仍会短暂闪现，体验略差，且历史接口仍会返回原文 JSON。

**Files likely to change**：

- `backend/src/services/itinerary/itinerary.service.ts`
- `backend/src/api/routes.ts`
- `frontend/src/App.tsx`
- （可选）`frontend/src/services/api.ts`（若在前端做兜底剥离）

**Tests to add or update**：

- 后端单测：`stripItineraryFence` 剥掉围栏块、保留围栏外文本。
- 后端集成测（`generate.test.ts`/`adjust.test.ts`）：断言所有 `token` 事件的 delta 不含 ` ```itinerary` 与原始 JSON 字段键；`projectMessages` 历史文本不含围栏块。
- 前端组件测：`itinerary` 为 `null` 时行程卡片不渲染；`onDone(null)` 后卡片隐藏。

## Risks & Considerations

- 流式围栏过滤需处理 chunk 边界（围栏标记可能被切开），须用有状态过滤而非简单 `indexOf`。
- 剥离只作用于「展示文本」，不能影响 `extractItineraryJson` 的解析输入。
- 卡片生命周期改动要确保同一会话内「调整」仍能正确更新，而不是误清空。
- 无数据风险：泄露的是用户本人已有的行程数据，不涉及跨用户或密钥泄露。

## Open Questions

- [NEEDS CLARIFICATION] 「不改变」确指哪种路径：是「调整后不更新」，还是「新会话重新生成后仍显示旧卡片」？两种都由同一粘滞状态根因导致，修复可同时覆盖。