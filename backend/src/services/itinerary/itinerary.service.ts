import { randomUUID } from "node:crypto";
import type { Agent } from "@earendil-works/pi-agent-core";
import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { z } from "zod";
import type { Itinerary, ItineraryItem, ItineraryItemType } from "../../domain/types.js";
import type { EncryptedStore } from "../../storage/index.js";
import { logger } from "../logging.js";

/** LLM 输出的结构化行程 JSON（zod 校验 + 后端补齐 id/status/时间戳）。 */
const itemSchema = z.object({
  day: z.number().int().min(1).max(30),
  type: z.enum(["attraction", "hotel", "transport", "dining"]),
  name: z.string().min(1),
  timeSlot: z.string().optional().default(""),
  location: z.string().optional().default(""),
  cost: z.number().nonnegative().optional().default(0),
});

const itinerarySchema = z.object({
  destination: z.string().min(1),
  days: z.number().int().min(1).max(30),
  budget: z.object({
    amount: z.number().nonnegative(),
    currency: z.string().optional().default("CNY"),
    scope: z.string().optional().default("local"),
  }),
  intercityTransport: z
    .object({ mode: z.string(), costEstimate: z.number().nonnegative() })
    .nullable()
    .optional(),
  items: z.array(itemSchema).min(1),
});

/** 提取回复文本中最后一个 ```itinerary / ```json 围栏代码块并解析为 JSON。 */
export function extractItineraryJson(text: string): unknown | null {
  const fence = /```(?:itinerary|json)\s*\n?([\s\S]*?)\n?\s*```/g;
  const candidates: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = fence.exec(text)) !== null) {
    candidates.push(match[1] ?? "");
  }
  for (let i = candidates.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(candidates[i] as string);
    } catch {
      // 尝试上一个代码块。
    }
  }
  return null;
}

/** 从 agent_end 的 messages 中拼接所有 assistant 文本。 */
export function extractFinalText(messages: AgentMessage[]): string {
  const parts: string[] = [];
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    if (Array.isArray(message.content)) {
      for (const block of message.content) {
        if (block.type === "text") parts.push(block.text);
      }
    }
  }
  return parts.join("\n");
}

const FENCE_BLOCK_RE = /```(?:itinerary|json)\s*\n?[\s\S]*?\n?\s*```/g;

/** 从完整文本中剥离 ```itinerary / ```json 协议围栏块（仅用于展示路径，不影响解析）。 */
export function stripItineraryFence(text: string): string {
  return text
    .replace(FENCE_BLOCK_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const FENCE_OPENERS = ["```itinerary", "```json"] as const;

function partialOpenerSuffixLength(s: string): number {
  let best = 0;
  for (const opener of FENCE_OPENERS) {
    for (let n = 1; n < opener.length; n++) {
      if (s.endsWith(opener.slice(0, n))) best = Math.max(best, n);
    }
  }
  return best;
}

export interface FenceTokenFilter {
  write(chunk: string): string;
  flush(): string;
}

/**
 * 流式地剔除协议围栏块：进入 ```itinerary / ```json 围栏后停止转发其原始 JSON。
 * 围栏是「尾部块」（自然语言在前），故进入即锁存持续丢弃；未闭合的 opener 前缀
 * 被暂扣，待确定非围栏后吐出，chunk 边界安全。
 */
export function createFenceFilter(): FenceTokenFilter {
  let held = "";
  let latched = false;

  return {
    write(chunk) {
      if (latched) return "";
      held += chunk;

      let earliest = -1;
      for (const opener of FENCE_OPENERS) {
        const idx = held.indexOf(opener);
        if (idx >= 0 && (earliest === -1 || idx < earliest)) earliest = idx;
      }
      if (earliest >= 0) {
        const visible = held.slice(0, earliest);
        held = "";
        latched = true;
        return visible;
      }

      const hold = partialOpenerSuffixLength(held);
      const visible = held.slice(0, held.length - hold);
      held = held.slice(held.length - hold);
      return visible;
    },

    flush() {
      const visible = held;
      held = "";
      return visible;
    },
  };
}

/** 校验并补齐 Itinerary（id/userId/status/时间戳/行程项 id），调整时复用既有 id 与 createdAt。 */
export function parseAndEnrich(
  json: unknown,
  existing?: Itinerary | null,
  userId?: string,
): Itinerary | null {
  const parsed = itinerarySchema.safeParse(json);
  if (!parsed.success) {
    logger.warn(`行程 JSON 校验失败：${parsed.error.issues.map((i) => i.message).join("; ")}`);
    return null;
  }
  const data = parsed.data;
  const now = new Date().toISOString();
  const id = existing?.id ?? randomUUID();
  const createdAt = existing?.createdAt ?? now;

  const items: ItineraryItem[] = data.items.map((item) => {
    const match = existing?.items.find(
      (e) => e.day === item.day && e.type === item.type && e.name === item.name,
    );
    return {
      id: match?.id ?? randomUUID(),
      day: item.day,
      type: item.type as ItineraryItemType,
      name: item.name,
      timeSlot: item.timeSlot,
      location: item.location,
      cost: item.cost,
      status: match?.status === "confirmed" ? "confirmed" : "proposed",
    };
  });

  return {
    id,
    userId: existing?.userId ?? userId ?? "",
    destination: data.destination,
    days: data.days,
    budget: { amount: data.budget.amount, currency: data.budget.currency, scope: "local" },
    intercityTransport: data.intercityTransport ?? null,
    status: existing?.status === "confirmed" ? "confirmed" : "draft",
    items,
    createdAt,
    updatedAt: now,
  };
}

/** 把外部/LLM 错误映射为用户可理解的失败提示，绝不泄露密钥或内部信息。 */
export function userSafeError(err: unknown): string {
  logger.error(`外部调用失败：${err instanceof Error ? err.name : ""}`);
  return "外部服务暂时不可用，已尝试重试仍失败，请稍后重试。";
}

export type TurnEvent =
  | { type: "token"; delta: string }
  | { type: "itinerary"; itinerary: Itinerary }
  | { type: "done"; itineraryId: string | null }
  | { type: "error"; message: string };

export interface RunTurnOptions {
  agent: Agent;
  store: EncryptedStore;
  userText: string;
  /** 当前登录用户 id，用于给产出的行程打归属。 */
  userId: string;
  /** 若本轮属于「调整」，传入已保存的行程以复用 id/createdAt。 */
  existingItinerary?: Itinerary | null;
  /** 本轮中断信号：连接断开/用户打断时置为 aborted，中止后不发收尾事件。 */
  signal?: AbortSignal;
  emit: (event: TurnEvent) => void;
}

export interface TurnResult {
  itinerary: Itinerary | null;
}

/**
 * 编排一轮「生成/调整」：驱动 Pi Agent，流式转发 token，解析结构化行程，
 * 加密落盘并发出 `itinerary` / `done` 事件（T018）。
 */
export async function runTurn(options: RunTurnOptions): Promise<TurnResult> {
  const { agent, store, userText, userId, existingItinerary, emit } = options;
  // 用容器对象承载闭包内赋值，避免 TS 控制流把闭包外读取收窄为 never。
  const state: { itinerary: Itinerary | null } = { itinerary: null };
  let failed = false;
  const tokenFilter = createFenceFilter();

  const unsubscribe = agent.subscribe(async (event) => {
    if (event.type === "message_update") {
      const streamEvent = event.assistantMessageEvent;
      if (streamEvent.type === "text_delta") {
        const visible = tokenFilter.write(streamEvent.delta);
        if (visible) emit({ type: "token", delta: visible });
      }
    } else if (event.type === "agent_end") {
      const finalText = extractFinalText(event.messages);
      const json = extractItineraryJson(finalText);
      const itinerary = json ? parseAndEnrich(json, existingItinerary, userId) : null;
      if (itinerary) {
        await store.save(itinerary);
        state.itinerary = itinerary;
        emit({ type: "itinerary", itinerary });
      }
    }
  });

  try {
    await agent.prompt(userText);
    if (!state.itinerary && agent.state.errorMessage) {
      failed = true;
      if (!options.signal?.aborted) {
        emit({ type: "error", message: userSafeError(new Error(agent.state.errorMessage)) });
      }
    }
  } catch (err) {
    failed = true;
    if (!options.signal?.aborted) {
      emit({ type: "error", message: userSafeError(err) });
    }
  } finally {
    unsubscribe();
  }

  // 用户主动打断/连接断开：不 flush 尾巴、不发 done/error，也不返回部分结果。
  if (options.signal?.aborted || agent.signal?.aborted) return { itinerary: null };

  const tail = tokenFilter.flush();
  if (tail) emit({ type: "token", delta: tail });

  if (!failed) {
    const itineraryId = state.itinerary?.id ?? existingItinerary?.id ?? null;
    emit({ type: "done", itineraryId });
  }
  return { itinerary: state.itinerary };
}

export interface ItineraryService {
  list(
    userId: string,
  ): Promise<{ id: string; status: string; createdAt: string; updatedAt: string; days?: number }[]>;
  get(userId: string, id: string): Promise<Itinerary | null>;
  remove(userId: string, id: string): Promise<boolean>;
}

/** 已保存行程的读取/列出/删除/导出，全部按归属用户过滤（T029/T030/T022）。 */
export function createItineraryService(store: EncryptedStore): ItineraryService {
  return {
    async list(userId) {
      const entries = await store.list();
      return entries
        .filter((entry) => entry.ownerId === userId)
        .map(({ id, status, createdAt, updatedAt, days }) => ({
          id,
          status,
          createdAt,
          updatedAt,
          days,
        }));
    },
    async get(userId, id) {
      const itinerary = await store.load(id);
      return itinerary && itinerary.userId === userId ? itinerary : null;
    },
    async remove(userId, id) {
      const itinerary = await store.load(id);
      if (!itinerary || itinerary.userId !== userId) return false;
      return store.remove(id);
    },
  };
}
