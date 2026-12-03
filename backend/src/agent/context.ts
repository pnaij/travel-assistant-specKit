import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Itinerary } from "../domain/types.js";

/**
 * 跨会话续用（FR-010 / T026）：把已落盘的历史行程作为新会话的上下文注入，
 * 使模型在后续对话中基于该行程继续调整、而不是重新生成。
 */
export function buildContinuationContext(itinerary: Itinerary): AgentMessage {
  const content = [
    "用户继续调整一份此前已保存的行程。当前行程（已保存版本）如下，请在此基础上响应后续需求，",
    "仅修改与用户反馈相关的部分，未受影响的内容保持不变。",
    "",
    "```itinerary",
    JSON.stringify(itinerary, null, 2),
    "```",
  ].join("\n");

  return {
    role: "system",
    content,
    timestamp: Date.now(),
  };
}