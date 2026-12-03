import type { Model, Models } from "@earendil-works/pi-ai";
import { createModels } from "@earendil-works/pi-ai";
import { deepseekProvider } from "@earendil-works/pi-ai/providers/deepseek";

export interface BuiltModels {
  models: Models;
  model: Model<any>;
}

/**
 * 装配 Pi 模型（T010 / research R1–R2）：
 * `createModels()` + `deepseekProvider()`，供 Agent 的 `streamFn` 使用。
 */
export function buildModels(options: { deepseekModel?: string } = {}): BuiltModels {
  const models = createModels();
  models.setProvider(deepseekProvider());

  const modelId = options.deepseekModel ?? "deepseek-flash";
  const model = models.getModel("deepseek", modelId);
  if (!model) {
    throw new Error(`DeepSeek 模型未找到：${modelId}`);
  }
  return { models, model };
}