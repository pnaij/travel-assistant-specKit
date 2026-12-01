import type { Message } from "../services/api";

export default function ChatThread({ messages }: { messages: Message[] }) {
  return (
    <div className="chat-thread">
      {messages.map((message) => (
        <div key={message.id} className={`message ${message.role}`}>
          <strong>{message.role === "user" ? "你" : "助手"}</strong>
          <p>{message.content}</p>
        </div>
      ))}
    </div>
  );
}