# Bug Assessment: 后端 Agent 被「固定 4 问门禁」锁死，模型自主性被削弱

- **Slug**: backend-bug-1
- **Created**: 2026-12-06
- **Source**: pasted text
- **Verdict**: valid
- **Severity**: high

## Report (verbatim or summarized)

> 现在的 backend 有关 agent 状态的设计有问题，每次都需要询问用户固定的 4 个问题，而且没回答完就不让继续往下走，LLM 的作用被削弱了

用户在多次交互中遇到：第一次提出需求后，模型反问「出发地/预算范围/天数/偏好」等固定反而套，并且**不答全 4 项之前不会交付任何行程**，导致 LLM 本来可以自主推断/补齐的部分退化成填表问答。

## Symptom

- 第一次生成时，模型偏向先把 4 个关键问题问一遍再输出；即使足够开始生成，也要等用户答全才继续。
- 期望：Agent 应该自己决定「已经足够生成 / 需要一次有针对性追问 / 需要一次整体重做提议」，而不是把 4 问固化为「逐项必须答全才往下走」。

## Reproduction

1. `POST /api/conversations`，然后首轮发送「去北京玩 3 天，预算 3000 元」。
2. 观察 `token` 事件与 `done`：当前实现会在未输出 ```itinerary``` 时给 `itineraryId=null`，前端因此隐藏卡片，且没有任何正文消息之外的结构化后续路径（用户要么填完问题，要么卡死在对话里）。
3. 本次会话实测（会话 `f8b4e3c0-b924-413c-8f63-6d511676ba7e`）首轮输出：「我先确认…3000 元是当地花销…出发城市是哪里…」并**未输出 itinerary**。这与报告中的「先发提问再要用户补全部信息」吻合。
4. 第三、第四步代码层证据（见下）共同确认后端没有显式 checklist 门禁，显式「先澄清再生成 + 仅最终输出围栏块才推送 itinerary」的组合导致了体验上的强制填表。

标注：[NEEDS CLARIFICATION] 报告中「固定的 4 个问题」所指的具体 4 项；后台系统提示词只显式举了目的地/天数/预算三个示例，第四个（出发地 / 偏好）是模型自发补问的。

## Suspected Code Paths

- `backend/src/agent/system-prompt.ts:12` — 「当关键信息缺失…先以简洁的提问澄清，再生成行程。不要臆测后直接生成。」把「行程不可立即生成」当成「要把缺失项逐个问完」的全局先决。
- `backend/src/agent/system-prompt.ts:28-50` — 只在「行程可最终确定时」才允许输出 ` ```itinerary `，且「本轮只是澄清则不要输出」。
- `backend/src/services/itinerary/itinerary.service.ts:211-218, 248-252` — `runTurn` 仅在 `agent_end` 中能解析出合法 `itinerary` 时才发 `itinerary` 事件；否则 `done.itineraryId=null`，因此前端卡片不展示（`App.tsx:48`）。在「部分答案也够生成」情况下，这一组合把模型「决定继续问」误翻译为「用户什么也看不到」。
- `backend/src/api/routes.ts:48-66` — `POST /conversations` 接受 `destination/days/budget`，但代码根本没有把它们用作生成上下文；首次生成请求中的结构化字段会直接被忽略。
- `backend/src/agent/agent.ts:21-41` — 同一段 `SYSTEM_PROMPT` 分配给「生成」和「调整」；`context.ts:8-21` 历史行程注入以 ` ```itinerary ` 围栏包回，一方面给了模型对齐例子，另一方面允许本地「行程文件 Re-parse」行为覆盖后续自由应答。
- `backend/tests/integration/generate.test.ts:26-33` — 集成测试单一 happy path，缺少「部分答案仍能生成」「只问一条针对性问题」「遇到不可解歧义才拦住」的回归。

## Root Cause Hypothesis

**置信度：高。** 代码里**没有软件层面的四问硬编码门禁**；该问题来自三个交互行为叠加：

1. 全局系统提示词把「缺失任一关键信息」笼统升级为「先澄清后再生成」，没有说明「哪些信息可自行假设并在行程里显式标注」、「什么样的冲突/歧义才必须打断」。
2. 结构化行程只有当模型**整轮**都认为是「最终行程」时才会被推送；否则前端直接视作「本轮无行程」，因此即使模型已经通过工具收集了足够信息、给出了同类建议，用户仍然啥卡片看不到。
3. `runTurn` / 前端对「澄清轮」无区分状态：澄清、建议、最终行程全靠模型自选写 ```itinerary``` 触发，没有明确「草稿/提议也可推送」的语义或协议，使 LLM 保守发问就等价于交互阻塞。

## Proposed Remediation

**Preferred**（保持维度小，仅改提示词 + 流程上层；不动 Pi Agent 循环）：

1. **修订 `SYSTEM_PROMPT` 决策树**：明确「至少 destination + days 即可给出『第一版草稿行程』（status=draft）；预算缺失时可用目的地常见消费水平合理估算并显式标注估算值；出发地未知时 `intercityTransport=null` 并在自然语言说明未含往返费用」。仅当目的地/天数**存在不可解歧义**或生成结果会明显违反约束时才做**单一、最有信息增益**的追问，并给出用户可一键采纳的默认口径。
2. **允许草稿下发**：在提示词中把「必须最终确定才能输出 ` ```itinerary `」放宽成「已经足以给出一版可调整的行程时就输出」。把「澄清」与「不可立即生成」从全局禁发改成例外。
3. **结构化首参透传**：`routes.ts` 的 `POST /conversations` 把 `destination/days/budget` 归一化成一条 `system` 上下文消息注入 Agent，便于与文案共参；模型仍可选择不依赖它。
4. **补相应测试**：模拟「用户只给目的地+天数 → faux 返回草稿行程」和「真正不可解歧义 → faux 仅澄清」，断言：前者 `itinerary` 事件被发出、后者明确只发 token + done(null)，不强制凑齐 4 字段。

**Alternatives**：
- 加 `missing_fields` 显式状态字段到协议（枚举 `draft/clarify/ready`）并前端同步渲染：信息密度更高，但需改前后端模型，超出本次最小变更范围。
- 通过 LLM again Pass 把缺失项结构化补齐（例如二次调用一个 `extract_trip_request` 工具）——工程量大且增加一轮模型等待，不解决核心「模型自发选择发问」问题。

**Files likely to change**：
- `backend/src/agent/system-prompt.ts`
- `backend/src/agent/context.ts`（如决定补充首参注入点）
- `backend/src/api/routes.ts`
- `backend/tests/integration/generate.test.ts`（新增至少两条不同决策路径）
- （可选）`frontend/src/App.tsx`（若草稿卡片与最终卡片区分）

**Tests to add or update**：
- 「部分信息足够 → 直接草稿行程」
- 「仅剩一处歧义 → 针对性单问、不返回 itinerary」
- 「结构化首参被注入上下文」
- 「调整后不再强制重新 4 问」

## Risks & Considerations

- 降低澄清比例与 spec FR-007「关键信息缺失或存在歧义时澄清」不一定冲突，但要在提示词中把「关键」的判定边界写清（信息可合理补齐 → 不算关键缺失），把草稿显式标注为假设值并在卡片中提示。
- 仅改提示词无法 100% 保证模型每次都遵守（本次实测已见过模型「先澄清 + 自发查工具给草案」混合路径），需要 2 条带有实际 faux 文本的单测作回归护栏。
- `agent.state.isStreaming` 模式下用户若并发发送会排队，本次不涉及；但添加结构化首参时必须维持会话内并发安全。

## Open Questions

- [NEEDS CLARIFICATION] 「固定 4 个问题」具体是哪 4 项（猜测 destination / days / budget / origin-preferences，但需在提示词里只明确这 4 项各自的对话框逻辑，或者直接采信模型自主决定）。
- [NEEDS CLARIFICATION] 报告显示草稿卡片的预期 UX：草稿展示时是否仍需保留「继续完善」入口（目前 `Chat.hasItinerary` 已有，可复用）。
