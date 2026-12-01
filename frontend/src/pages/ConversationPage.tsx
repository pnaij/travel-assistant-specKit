import { useState } from "react";
import ChatThread from "../components/ChatThread";
import ItineraryActions from "../components/ItineraryActions";
import ItineraryView from "../components/ItineraryView";
import {
  createConversation,
  exportItinerary,
  saveItinerary,
  sendMessage,
  type Itinerary,
  type Message,
} from "../services/api";

export default function ConversationPage() {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [draft, setDraft] = useState("");

  async function ensureConversation(): Promise<string> {
    if (conversationId) {
      return conversationId;
    }
    const conversation = await createConversation();
    setConversationId(conversation.conversation_id);
    return conversation.conversation_id;
  }

  async function handleSend(): Promise<void> {
    if (!draft.trim()) {
      return;
    }
    const id = await ensureConversation();
    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: draft,
      created_at: new Date().toISOString(),
    };
    setMessages((previous) => [...previous, userMessage]);
    const content = draft;
    setDraft("");
    const result = await sendMessage(id, content);
    setMessages((previous) => [...previous, result.message]);
    if (result.itinerary) {
      setItinerary(result.itinerary);
    }
  }

  async function handleSave(): Promise<void> {
    if (conversationId) {
      await saveItinerary(conversationId);
    }
  }

  async function handleExport(): Promise<void> {
    if (conversationId) {
      const text = await exportItinerary(conversationId);
      navigator.clipboard?.writeText(text);
      window.alert("行程已复制到剪贴板");
    }
  }

  return (
    <main className="conversation-page">
      <ItineraryView itinerary={itinerary} />
      <ItineraryActions onSave={handleSave} onExport={handleExport} />
      <ChatThread messages={messages} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSend();
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="描述你的出行计划…"
          aria-label="消息输入"
        />
        <button type="submit">发送</button>
      </form>
    </main>
  );
}