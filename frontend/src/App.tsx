import { useState } from "react";
import Chat from "./components/Chat";
import ItineraryView from "./components/ItineraryView";
import { createConversation, sendMessage } from "./services/api";
import type { Itinerary } from "./types";

interface Message {
  role: "user" | "assistant";
  text: string;
}

export default function App() {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [streaming, setStreaming] = useState("");
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSend(text: string) {
    if (busy) return;
    setBusy(true);
    setStreaming("");
    const history = [...messages, { role: "user" as const, text }];
    setMessages(history);

    try {
      const isNewConversation = conversationId === null;
      if (isNewConversation) {
        // 新会话开头清空上一份行程卡片，避免遗留旧卡片（bug frontend-bug-1）。
        setItinerary(null);
      }
      const id = conversationId ?? (await createConversation());
      setConversationId(id);

      let assistant = "";
      await sendMessage(id, text, {
        onToken: (delta) => {
          assistant += delta;
          setStreaming(assistant);
        },
        onItinerary: (next) => setItinerary(next),
        onError: (message) => {
          const suffix = assistant ? "\n" : "";
          assistant = `${assistant}${suffix}${message}`;
          setStreaming(assistant);
        },
        onDone: (itineraryId) => {
          // 本轮未产出行程（澄清/错误）时隐藏卡片；产出行程时卡片由 onItinerary 更新。
          if (itineraryId === null) setItinerary(null);
        },
      });

      setMessages([...history, { role: "assistant", text: assistant }]);
      setStreaming("");
    } catch (err) {
      setStreaming((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>旅行助手</h1>
        <p>用文字告诉我目的地、天数与预算，我为你生成四类完整行程，并可实时调整。</p>
      </header>

      <main className="app-main">
        <div className="messages" aria-live="polite">
          {messages.map((message, index) => (
            <div key={index} className={`message message-${message.role}`}>
              <div className="message-body">{message.text}</div>
            </div>
          ))}
          {streaming ? (
            <div className="message message-assistant">
              <div className="message-body">{streaming}</div>
            </div>
          ) : null}
        </div>

        {itinerary ? <ItineraryView itinerary={itinerary} busy={busy} onFeedback={handleSend} /> : null}

        <Chat busy={busy} onSend={handleSend} />
      </main>
    </div>
  );
}