# Agent 决策与工具契约（LLM ↔ 代码）

本文件锁定后端 agent 的模型结构化输出与工具接口，供实现与契约测试对齐。领域模型见
[data-model.md](../data-model.md)，HTTP 契约见 [api.md](./api.md)。

## 决策输出（decide 节点）

`decide` 节点调用模型，要求返回一个 JSON 对象（结构化输出方式见 research.md R15）：

```json
{
  "action": "ask | generate | revise | save | off_topic",
  "reply": "展示给用户的自然语言回复",
  "slots": {
    "destination": "东京",
    "start_date": "2026-12-10",
    "travelers": 2
  }
}
```

| 字段 | 类型 | 约束 |
|------|------|------|
| action | enum | 必填，五值之一 |
| reply | string | 必填、非空，模型自然文案；护栏触发时被覆盖 |
| slots | object | 可空；仅含本轮新确认且非空的字段 |

`slots` 仅接受白名单字段：`destination` / `start_date` / `end_date` / `travelers` /
`interests` / `pace` / `budget`；其余键忽略。

## 确定性护栏（validate）

`validate` 节点只读决策、合并 `slots`，在下列任一命中时否决模型决策：

| 规则 | 触发条件 | 强制结果 |
|------|----------|----------|
| FR-003 | 关键项缺少（`destination`/`start_date`/`end_date`/`travelers`）且 `action != ask` | `action=ask`，`reply` 为该字段的确定性追问 |
| FR-004 | 新 `slot` 与既有 `facts` 同名不同值 | `action=ask`，`reply` 指明具体矛盾字段 |
| FR-009 | 修改/生成越界（如超预算、天数不一致） | `action=ask`，`reply` 说明冲突并给替代 |

护栏不生成正常话术；未命中时完整放行模型决策。

## 工具（外部服务）

| 工具 | 输入 | 输出 | 降级 |
|------|------|------|------|
| `get_weather` | `destination: string` | `{temp_C, text, code} \| null` | 失败返回 null，不阻塞 |
| `get_coordinates` | `destination: string` | `(lon, lat) \| null` | 失败返回 null |
| `get_distance` | `origin`、`target` 坐标/名称 | `{km, minutes} \| null` | 失败返回 null |

天气/地图失败时，模型据 null 在 `reply` 中诚实说明「天气/距离不可用」，而非暴露原始错误
（FR-012、章程原则五）。

## 保存（save 节点）

`save` 仅做持久化（写 `itinerary.saved` 事件、状态置 `saved`）；确认话术来自 `decide` 的
`reply`。无 itinerary 时由护栏短路为 `ask`。

## 契约测试锁定

- decide 输出 schema 与 action 枚举由契约测试断言（FakeLLM）。
- 护栏三条规则各一条单测，并校验 `reply` 覆盖模型文案。
- 工具降级：天气/地图返回 null 时不抛错、不阻塞、文案诚实。