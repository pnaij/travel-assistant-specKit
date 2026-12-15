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
  /** 归属用户；list/get/remove/export 均按此过滤。 */
  userId: string;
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

/** 两级角色：管理员与普通用户。 */
export type Role = "admin" | "user";

/** 用户账号（含不可逆口令哈希，绝不落盘明文密码）。 */
export interface User {
  id: string;
  /** 规范化后唯一（去首尾空白、统一小写）。 */
  username: string;
  /** scrypt 哈希（含盐与参数），不可逆。 */
  passwordHash: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
}

/** 会话令牌（内存，不落盘）——概念说明见 data-model.md。 */
export interface SessionToken {
  token: string;
  userId: string;
  expiresAt: number;
}

/** 会话历史消息的脱敏投影（正文加密落盘前即为此形态）。 */
export interface ConversationMessage {
  role: "user" | "assistant";
  text: string;
  ts: string;
}

/** 标题来源：自动生成或人工命名（旧数据缺省 null）。 */
export type TitleSource = "auto" | "manual";

/** 持久标题状态；`generating` 只是进程内任务合并投影，不落盘。 */
export type TitleStatus = "pending" | "ready" | "failed";

export interface Conversation {
  id: string;
  /** 归属用户；仅归属用户可访问。 */
  userId: string;
  itineraryId: string | null;
  messages: ConversationMessage[];
  /** 会话标题（仅存于密文对象，绝不进入明文索引）；无标题为 null。 */
  title: string | null;
  /** 标题来源；旧数据缺省 null。 */
  titleSource: TitleSource | null;
  /** 标题状态；旧数据缺省 pending。 */
  titleStatus: TitleStatus;
  createdAt: string;
  updatedAt: string;
}
