# Bug Verification: 后端 Agent 被「固定 4 问门禁」锁死，模型自主性被削弱

- **Slug**: backend-bug-1
- **Tested**: 2026-12-06
- **Assessment**: ./assessment.md
- **Fix**: ./fix.md
- **Result**: verified

## Summary

原报告用例（"去北京玩 3 天，预算 3000 元"）在真实 DeepSeek 长跑下当前实现中直接产出草稿 itinerary（8.47s），未出现「4 问门禁」言论；并显式声明假设当地预算 + 默认不含往返大交通；新决策契约 + 结构首参注入 + 全量后端测试套件与 typecheck 均通过，无回归。

## Checks Performed

| Check | Command / Action | Result | Notes |
|-------|------------------|--------|-------|
| 原始症状复现（真实 LLM） | `python3 -I /tmp/verify-backend-bug-1.py`（对该后端发起原报告字符串的一轮请求） | pass | **9 checks, 0 failed**（见下） |
| 新增决策契约单测+分支集成 | `npx vitest run tests/unit/system-prompt.test.ts tests/integration/conversation-bootstrap.test.ts tests/integration/clarification.test.ts` | pass | 由 fix 阶段实测 RED → GREEN |
| 后端全量回归 | `npx vitest run` | pass | **34 passed (11 files)** |
| 类型检查 | `npx tsc -p tsconfig.json --noEmit` | pass | — |

真实 LLM 复现的 9 项断言（输入"去北京玩 3 天，预算 3000 元"，DeepSeek `deepseek-flash`，耗时 8.47s）：

1. 有 draft itinerary — PASS
2. done.itineraryId 已下发 — PASS
3. 四类齐备（attraction/dining/hotel/transport） — PASS
4. 天数匹配：3 — PASS
5. 预算金额 = 3000 — PASS
6. 预算 scope = local — PASS
7. 没有再发固定 4 问（未出现「出发城市是哪里」「当地花销？」等盘问句） — PASS
8. 可见文本不含 `+` `itinerary 围栏 — PASS（既有 frontend-bug-1 修复效果未破坏）
9. 自然语言中明示假设/默认/消费口径（"未提供出发地…不含往返大交通… `intercityTransport` 为 null"） — PASS

## Output Excerpts

后端全套 + typecheck：

```
 Test Files  11 passed (11)
      Tests  34 passed (34)
OK (tsc)
```

真实 LLM 复现断言明细：

```
PASS  有 draft itinerary
PASS  done.itineraryId 已下发
PASS  四类齐备
PASS  天数匹配输入
PASS  预算 = 用户输入 3000
PASS  预算 scope = local
PASS  无固定 4 问终于被忽略
PASS  可见文本不含协议围栏
PASS  明示了默认假设 / 消费口径
RESULT: 9 checks, 0 failed
elapsed=8.47s
```

可见文本节选（证明是「给出草稿并显式标注假设」而不是「问卷盘问」）：

> 已按你给的「北京 3 天、预算 3000 元（当地花销）」排了一版草稿。假设：你没提供出发地，所以 3000 元仅指当地花销（住宿 + 餐饮 + 门票 + 市内交通），不含往返北京的大交通，因此 `intercityTransport` 为 null。

## Residual Risks

- 仅验证了单一原报告提示词，模型其它提示分支可能复现「会先调查 → 再给草稿」的中间程序。该行为属合理自主，而不是回到原来的「4 问门禁」。
- LLM 是否遇到其它极端输入（如极高歧义目的地）时优先追问仍取决于模型训练；当前 system-prompt 已明确决策树「只问一个最具信息增益的问题 + 给出默认值便于继续」，避免必填四问。
- 前端未配 UI 显示「假设/默认」徽标视图；本轮自然语言中已包含假设信息，仍可经现有 `Chat` 继续调整（已有「继续调整行程」占位文案）。

## Recommendation

关闭该 bug —— 原报告症状经真实 DeepSeek 复现验证消除，决策契约 / 首参注入 / 全量回归均通过，无可观察的回归。
