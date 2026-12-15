export type ItineraryItemType = "attraction" | "hotel" | "transport" | "dining";
export type ItineraryItemStatus = "proposed" | "confirmed" | "replaced" | "removed";
export type ItineraryStatus = "draft" | "confirmed";

export interface Budget {
  amount: number;
  currency: string;
  scope: "local";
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
  userId?: string;
  destination: string;
  days: number;
  budget: Budget;
  intercityTransport?: IntercityTransport | null;
  status: ItineraryStatus;
  items: ItineraryItem[];
  createdAt: string;
  updatedAt: string;
}

export interface ItinerarySummary {
  id: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  /** 行程天数（非敏感，用于列表展示；旧数据可能缺失）。 */
  days?: number;
}

export type Role = "admin" | "user";

export interface User {
  id: string;
  username: string;
  role: Role;
}

export interface UserAccount extends User {
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary {
  id: string;
  itineraryId: string | null;
  createdAt: string;
  updatedAt: string;
  title: string | null;
  titleSource: TitleSource | null;
  titleStatus: TitleStatus;
}

export interface ConversationMessage {
  role: "user" | "assistant";
  text: string;
  ts: string;
}

/** 应用内视图（非 URL 路由）：任意时刻仅激活一个，切换不销毁聊天页状态。 */
export type View = "chat" | "itineraries" | "itinerary-detail" | "change-password" | "user-admin";

/**
 * 生成阶段（非持久化）：`busy = thinking | streaming`。
 * `thinking` 指已发送、尚未收到首个正文 token；首个 token 到达后进入 `streaming`。
 */
export type GenerationPhase = "idle" | "thinking" | "streaming";

export type TitleSource = "auto" | "manual";

export type TitleStatus = "pending" | "generating" | "ready" | "failed";
