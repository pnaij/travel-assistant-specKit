import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Itinerary } from "../domain/types.js";

/** `POST /conversations` 允许传入的结构化首参（全部可选）。 */
export interface TripSeed {
  destination?: string;
  days?: number;
  budget?: { amount?: number; currency?: string };
  /** 可选偏好原文（如饮食、出发地、节奏、避免项）。 */
  preferences?: Record<string, unknown>;
}

/** 给出任意 body 的干净 TripSeed 视图；非对象/非数字会被丢弃，不抛出。 */
export function normalizeTripSeed(raw: unknown): TripSeed | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const seed: TripSeed = {};

  if (typeof o.destination === "string" && o.destination.trim()) {
    seed.destination = o.destination.trim();
  }
  if (typeof o.days === "number" && Number.isFinite(o.days) && o.days >= 1 && o.days <= 30) {
    seed.days = Math.trunc(o.days);
  }
  if (o.budget && typeof o.budget === "object") {
    const b = o.budget as Record<string, unknown>;
    const amount = typeof b.amount === "number" && Number.isFinite(b.amount) ? b.amount : undefined;
    const currency = typeof b.currency === "string" && b.currency.trim() ? b.currency.trim() : "CNY";
    if (amount !== undefined || currency) {
      seed.budget = { ...(amount !== undefined ? { amount } : {}), currency };
    }
  }
  if (o.preferences && typeof o.preferences === "object") {
    seed.preferences = o.preferences as Record<string, unknown>;
  }

  return Object.keys(seed).length > 0 ? seed : null;
}

/** 后端把结构化首参以一条 system 消息的形式追加到上下文（不是给用户看的「补全问卷」）。 */
export function buildTripSeedContext(seed: TripSeed): AgentMessage {
  const payload: Record<string, unknown> = {};
  if (seed.destination) payload.destination = seed.destination;
  if (seed.days !== undefined) payload.days = seed.days;
  if (seed.budget) {
    const { amount, currency = "CNY" } = seed.budget;
    payload.budget = {
      ...(amount !== undefined ? { amount } : {}),
      currency,
      scope: "local",
    };
  }
  if (seed.preferences && Object.keys(seed.preferences).length > 0) {
    payload.preferences = seed.preferences;
  }
  const content = [
    "用户本次已经结构化给出的旅行需求，请直接据此生成草稿行程；若有缺失项，按系统提示的决策树自主判断是否需要单一追问，不要发起固定四问问卷。",
    JSON.stringify(payload, null, 2),
  ].join("\n");
  return {
    role: "system",
    content,
    timestamp: Date.now(),
  };
}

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