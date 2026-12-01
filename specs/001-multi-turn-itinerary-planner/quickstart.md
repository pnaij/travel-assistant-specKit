# Quickstart: 端到端验证指南

证明功能可用的可运行验证场景。不含完整实现代码；实现细节见后续 `tasks.md` 与实
现阶段。接口与数据结构见 [contracts/](./contracts/) 与 [data-model.md](./data-model.md)。

## 前置条件

- Python 3.13 + `uv`（后端）
- Node 20+ 与 npm（前端）
- 环境变量（后端，写入 `.env`，勿提交）：
  - `DEEPSEEK_API_KEY`（LLM 调用）
  - `AMAP_KEY`（高德 Web 服务 API）
- wttr.in 无需 key。

## 安装与启动

```bash
# 后端
uv sync
uv run uvicorn --factory travel_assistant_speckit.api.app:create_app --reload

# 前端（另开终端）
cd frontend
npm install
npm run dev
```

打开前端地址，进入主对话页。

## 验证场景

### 1. 生成初始行程（P1）

1. 发送"我计划去东京玩 5 天"。
2. 期望：助手追问缺失信息（出发日期、同行人数、兴趣偏好）。
3. 依次回答，助手最终输出包含每日活动、起止时间、交通与住宿建议的行程草案。

对应 FR-001/002/003。

### 2. 迭代修改行程（P2）

1. 在上一步生成的行程下，发送"第二天太赶了，减少一个景点"。
2. 期望：助手返回更新后的行程，并说明被移除/顺延的内容。

对应 FR-005。

### 3. 保存 / 查看 / 导出（P3）

1. 发送"就这样，帮我保存"。
2. 期望：返回保存确认。
3. 刷新页面或重开会话，确认可查看已保存行程。
4. 请求导出，得到可复制的文本行程。

对应 FR-006/007/008。

### 4. 持久化与恢复

1. 检查 `data/conversations/{conversation_id}.jsonl` 已写入事件记录（结构见
   [events.md](./contracts/events.md)）。
2. 重启后端，`GET /conversations/{id}` 应重放并返回与之前一致的会话历史。

对应 FR-001 与 [R5](./research.md#r5-对话持久化-jsonl)。

## 边界验证

- 只发"去东京" → 助手应逐项追问，不臆测关键参数（FR-003）。
- 先说"5 天"后说"7 天" → 助手指出矛盾并请求澄清（FR-004）。
- 发送闲聊（"今天天气真好"）→ 助手得体回应并引导回规划（FR-010）。
- 修改请求超出预算 → 助手提示冲突并给替代方案（FR-009）。

## 质量门禁（合并前）

```bash
# 后端
uv run ruff check . && uv run mypy src && uv run pytest --cov --cov-fail-under=80

# 前端
cd frontend && npm run lint && npx tsc --noEmit && npm test
```

期望：lint/type 零错误；后端业务逻辑覆盖率 ≥90%、整体 ≥80%；所有契约、集成、单元
测试通过。