# CLAUDE.md

本文件为 Claude Code 的工作约束。模型 ID 对应关系以 `~/.claude/settings.json` 中的环境变量为准。

## 交流语言

- 所有回复一律使用中文；代码、报错、标识符等专有名词保留原样。

## 模型约束

- **主 agent（本会话）**：使用 **pro** 模型 —— `jd/deepseek-v4-pro-0813`。
- **subagent（子代理）**：一律使用 **flash** 模型 —— `jd/DeepSeek-V4.1-Flash-1017`。派发 subagent 时通过 `model` 参数指定，不要使用主 agent 模型。

## 工作分工

- **计划的生成、审核、修改**：由主 agent（pro）完成。
- **计划的执行**：派发 subagent（flash）执行具体任务，主 agent 只负责编排与汇总结果，避免把执行细节（大段文件内容、冗长日志等）灌入主 agent 上下文、污染主 agent 的上下文。

## 执行示例

```text
// 派发 subagent（flash）执行计划中的独立任务
Agent(model: "flash", prompt: "执行 tasks.md 中的第 N 项任务……")
```

主 agent 应保持上下文精简：拿到 subagent 的结论即可，不要在中途读取、粘贴其执行过程产物。