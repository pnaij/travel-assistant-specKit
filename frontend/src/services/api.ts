export interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  created_at: string;
}

export interface Activity {
  name: string;
  type: string;
  start_time?: string | null;
  end_time?: string | null;
  notes?: string | null;
}

export interface DayPlan {
  date: string;
  accommodation?: string | null;
  activities: Activity[];
}

export interface Itinerary {
  id: string;
  destination: string;
  start_date: string;
  end_date: string;
  travelers: number;
  budget?: number | null;
  days: DayPlan[];
  status: string;
}

export interface Conversation {
  conversation_id: string;
  status: string;
  created_at: string;
}

export interface SendMessageResult {
  message: Message;
  itinerary: Itinerary | null;
}

const BASE = import.meta.env.VITE_API_BASE ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, init);
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return (await response.json()) as T;
}

export async function createConversation(): Promise<Conversation> {
  return request<Conversation>("/conversations", { method: "POST" });
}

export async function sendMessage(
  conversationId: string,
  content: string,
): Promise<SendMessageResult> {
  return request<SendMessageResult>(`/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
}

export async function saveItinerary(conversationId: string): Promise<{ status: string }> {
  return request<{ status: string }>(`/conversations/${conversationId}/itinerary/save`, {
    method: "POST",
  });
}

export async function exportItinerary(conversationId: string): Promise<string> {
  const response = await fetch(`${BASE}/conversations/${conversationId}/itinerary/export`);
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.text();
}