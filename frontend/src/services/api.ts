import type {
  ConversationMessage,
  ConversationSummary,
  Itinerary,
  ItinerarySummary,
} from "../types";
import { authFetch } from "./auth.api";

const BASE = "/api";

async function errorText(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ?? `请求失败（HTTP ${res.status}）`;
  } catch {
    return `请求失败（HTTP ${res.status}）`;
  }
}

export interface CreateConversationBody {
  destination?: string;
  days?: number;
  budget?: { amount: number; currency?: string };
  itineraryId?: string;
}

export async function createConversation(body: CreateConversationBody = {}): Promise<string> {
  const res = await authFetch(`${BASE}/conversations`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await errorText(res));
  const data = (await res.json()) as { conversationId: string };
  return data.conversationId;
}

export interface SendHandlers {
  onToken?: (delta: string) => void;
  onItinerary?: (itinerary: Itinerary) => void;
  onDone?: (itineraryId: string | null) => void;
  onError?: (message: string) => void;
}

function handleSseBlock(raw: string, handlers: SendHandlers): void {
  let event = "message";
  const dataLines: string[] = [];
  for (const line of raw.split("\n")) {
    if (line.startsWith("event:")) event = line.slice("event:".length).trim();
    else if (line.startsWith("data:")) dataLines.push(line.slice("data:".length).trim());
  }
  if (dataLines.length === 0) return;

  let data: unknown;
  try {
    data = JSON.parse(dataLines.join("\n"));
  } catch {
    return;
  }

  switch (event) {
    case "token":
      handlers.onToken?.((data as { delta: string }).delta);
      break;
    case "itinerary":
      handlers.onItinerary?.((data as { itinerary: Itinerary }).itinerary);
      break;
    case "done":
      handlers.onDone?.((data as { itineraryId: string | null }).itineraryId);
      break;
    case "error":
      handlers.onError?.((data as { message: string }).message);
      break;
  }
}

export interface SendMessageOptions {
  /** 用户打断：中止底层 fetch 与 reader 循环（以 AbortError reject，区别于 error 事件）。 */
  signal?: AbortSignal;
}

/** 通过 SSE 发送消息并流式接收 token/itinerary/done/error 事件。 */
export async function sendMessage(
  conversationId: string,
  text: string,
  handlers: SendHandlers,
  options: SendMessageOptions = {},
): Promise<void> {
  const res = await authFetch(`${BASE}/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
    signal: options.signal,
  });

  if (!res.ok || !res.body) {
    handlers.onError?.(await errorText(res));
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index = buffer.indexOf("\n\n");
    while (index >= 0) {
      const block = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      handleSseBlock(block, handlers);
      index = buffer.indexOf("\n\n");
    }
  }
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const res = await authFetch(`${BASE}/conversations`);
  if (!res.ok) throw new Error(await errorText(res));
  const data = (await res.json()) as { conversations: ConversationSummary[] };
  return data.conversations;
}

export async function getConversationMessages(id: string): Promise<ConversationMessage[]> {
  const res = await authFetch(`${BASE}/conversations/${id}/messages`);
  if (!res.ok) throw new Error(await errorText(res));
  const data = (await res.json()) as { messages: ConversationMessage[] };
  return data.messages;
}

export async function requestConversationTitle(
  id: string,
  options: { keepalive?: boolean } = {},
): Promise<ConversationSummary> {
  const res = await authFetch(`${BASE}/conversations/${id}/title`, {
    method: "POST",
    keepalive: options.keepalive,
  });
  if (!res.ok) throw new Error(await errorText(res));
  const data = (await res.json()) as { summary: ConversationSummary };
  return data.summary;
}

export async function renameConversation(id: string, title: string): Promise<ConversationSummary> {
  const res = await authFetch(`${BASE}/conversations/${id}/title`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error(await errorText(res));
  const data = (await res.json()) as { summary: ConversationSummary };
  return data.summary;
}

export async function retryConversationTitle(id: string): Promise<ConversationSummary> {
  return requestConversationTitle(id);
}

export async function listItineraries(): Promise<ItinerarySummary[]> {
  const res = await authFetch(`${BASE}/itineraries`);
  if (!res.ok) throw new Error(await errorText(res));
  const data = (await res.json()) as { itineraries: ItinerarySummary[] };
  return data.itineraries;
}

export async function getItinerary(id: string): Promise<Itinerary | null> {
  const res = await authFetch(`${BASE}/itineraries/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(await errorText(res));
  const data = (await res.json()) as { itinerary: Itinerary };
  return data.itinerary;
}

export async function deleteItinerary(id: string): Promise<void> {
  const res = await authFetch(`${BASE}/itineraries/${id}`, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(await errorText(res));
}
