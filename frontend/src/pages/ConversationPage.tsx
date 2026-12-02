import { useCallback, useRef, useState } from "react";
import ChatThread from "../components/ChatThread";
import Composer from "../components/Composer";
import ItineraryActions from "../components/ItineraryActions";
import ItineraryView from "../components/ItineraryView";
import Toast, { type ToastItem } from "../components/Toast";
import {
  ApiError,
  createConversation,
  downloadText,
  exportItinerary,
  saveItinerary,
  sendMessage,
  type Itinerary,
  type Message,
} from "../services/api";
import styles from "./ConversationPage.module.css";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function toReadableError(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message || "请求失败，请稍后重试";
  }
  return "网络异常，请确认服务已启动";
}

export default function ConversationPage() {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [draft, setDraft] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toastSeq = useRef(0);

  const pushToast = useCallback((kind: ToastItem["kind"], message: string) => {
    toastSeq.current += 1;
    const id = `toast-${toastSeq.current}`;
    setToasts((previous) => [...previous, { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
    }, 4000);
  }, []);

  const ensureConversation = useCallback(async (): Promise<string> => {
    if (conversationId) {
      return conversationId;
    }
    const conversation = await createConversation();
    setConversationId(conversation.conversation_id);
    return conversation.conversation_id;
  }, [conversationId]);

  async function handleSend(): Promise<void> {
    const content = draft.trim();
    if (!content || isLoading) {
      return;
    }
    setDraft("");
    setIsLoading(true);
    setMessages((previous) => [
      ...previous,
      { id: newId(), role: "user", content, created_at: new Date().toISOString() },
    ]);
    try {
      const id = await ensureConversation();
      const result = await sendMessage(id, content);
      setMessages((previous) => [...previous, result.message]);
      if (result.itinerary) {
        setItinerary(result.itinerary);
      }
    } catch (error) {
      pushToast("error", toReadableError(error));
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSave(): Promise<void> {
    if (!conversationId) return;
    try {
      await saveItinerary(conversationId);
      pushToast("success", "行程已保存");
    } catch (error) {
      pushToast("error", toReadableError(error));
    }
  }

  async function handleExport(): Promise<void> {
    if (!conversationId) return;
    try {
      const text = await exportItinerary(conversationId);
      try {
        await navigator.clipboard?.writeText(text);
      } catch {
        // Clipboard unavailable — still offer a download below.
      }
      downloadText("行程.txt", text);
      pushToast("success", "行程已导出");
    } catch (error) {
      pushToast("error", toReadableError(error));
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.chat}>
        <ChatThread messages={messages} isLoading={isLoading} />
        <Composer draft={draft} onDraftChange={setDraft} onSend={handleSend} disabled={isLoading} />
      </div>
      {itinerary && (
        <aside className={styles.itinerary} aria-label="行程">
          <ItineraryView itinerary={itinerary} />
          <ItineraryActions onSave={handleSave} onExport={handleExport} hasItinerary />
        </aside>
      )}
      <Toast items={toasts} />
    </div>
  );
}