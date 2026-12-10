import { Agent } from "@earendil-works/pi-agent-core";
import type { AgentMessage, AgentTool } from "@earendil-works/pi-agent-core";
import type { Model, Models } from "@earendil-works/pi-ai";
import type { ConversationMessage, Itinerary } from "../domain/types.js";
import type { TripSeed } from "./context.js";
import { buildContinuationContext, buildTripSeedContext } from "./context.js";
import { SYSTEM_PROMPT } from "./system-prompt.js";

export interface TravelAgentOptions {
  models: Models;
  model: Model<any>;
  tools: AgentTool[];
  /** 传入已保存的历史行程时，会话将以「继续调整」模式启动（FR-010）。 */
  continuationItinerary?: Itinerary | null;
  /** `POST /conversations` 携带的结构化首参（可选），以 system 消息形式注入避免模型二次询问。 */
  tripSeed?: TripSeed | null;
  /** 跨登录续用时注入的脱敏历史消息（用户/助手），作为上下文回放。 */
  history?: ConversationMessage[];
}

/**
 * 装配 Pi Agent（宪法 I / T010 / T016）：
 * `initialState` 注入系统提示词、模型与历史上下文，`streamFn` 复用
 * `models.streamSimple`，旅行能力以 `AgentTool` 挂到 `agent.state.tools`。
 */
export function createTravelAgent(options: TravelAgentOptions): Agent {
  const messages: AgentMessage[] = [];
  if (options.continuationItinerary) {
    messages.push(buildContinuationContext(options.continuationItinerary));
  }
  if (options.tripSeed) {
    messages.push(buildTripSeedContext(options.tripSeed));
  }
  if (options.history && options.history.length > 0) {
    const transcript = options.history
      .map((entry) => `${entry.role === "user" ? "用户" : "助手"}：${entry.text}`)
      .join("\n\n");
    messages.push({
      role: "system",
      content: `以下是此前对话的脱敏历史，请基于此继续响应，不要重复已询问/已解答的内容：\n\n${transcript}`,
      timestamp: Date.parse(options.history[0]?.ts ?? "") || Date.now(),
    });
  }

  const agent = new Agent({
    initialState: {
      systemPrompt: SYSTEM_PROMPT,
      model: options.model,
      tools: [],
      messages,
    },
    streamFn: options.models.streamSimple.bind(options.models),
    // 旅行工具多为只读检索，出站已自带超时+重试（宪法 III），无幂等副作用。
    toolExecution: "parallel",
  });

  agent.state.tools = options.tools;
  return agent;
}
