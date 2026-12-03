import type { AgentMessage } from "@earendil-works/pi-agent-core";

/** 行程项类型：四类齐全（FR-001）。 */
export type ItineraryItemType = "attraction" | "hotel" | "transport" | "dining";

/** 行程项状态机：proposed → confirmed | replaced | removed。 */
export type ItineraryItemStatus = "proposed" | "confirmed" | "replaced" | "removed";

/** 行程状态机：draft → confirmed。 */
export type ItineraryStatus = "draft" | "confirmed";

/** 反馈变更动作（FR-005）。 */
export type FeedbackChange = "replace" | "remove" | "add" | "reschedule";

/** 预算口径固定为 local（当地花销），跨城大交通单列。 */
export interface Budget {
  amount: number;
  currency: string;
  scope: "local";
}

export interface TripRequest {
  destination: string;
  /** 天数 1–30。 */
  days: number;
  budget: Budget;
  preferences?: Record<string, unknown>;
}

export interface IntercityTransport {
  mode: string;
  costEstimate: number;
}

export interface ItineraryItem {
  id: string;
  day: number;
  type: ItineraryItemType;
  name: string;
  timeSlot: string;
  location: string;
  cost: number;
  status: ItineraryItemStatus;
  sourceRef?: string;
}

export interface Itinerary {
  id: string;
  destination: string;
  days: number;
  budget: Budget;
  intercityTransport?: IntercityTransport | null;
  status: ItineraryStatus;
  items: ItineraryItem[];
  createdAt: string;
  updatedAt: string;
}

export interface Feedback {
  targetItemId?: string;
  change: FeedbackChange;
  payload: string;
  appliedAt: string;
}

export interface Conversation {
  id: string;
  /** Pi 会话消息（内存态，不落盘）。 */
  messages: AgentMessage[];
  itineraryId?: string;
}