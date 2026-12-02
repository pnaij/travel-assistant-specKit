import { useEffect, useRef } from "react";
import MessageBubble from "./MessageBubble";
import EmptyState from "./EmptyState";
import styles from "./ChatThread.module.css";
import type { Message } from "../services/api";

export default function ChatThread({
  messages,
  isLoading = false,
}: {
  messages: Message[];
  isLoading?: boolean;
}) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, isLoading]);

  if (messages.length === 0 && !isLoading) {
    return <EmptyState />;
  }

  return (
    <div className={styles.thread} aria-live="polite">
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
      {isLoading && (
        <div className={styles.thinking} data-role="assistant">
          思考中…
        </div>
      )}
      <div ref={endRef} data-testid="thread-end" />
    </div>
  );
}