import styles from "./MessageBubble.module.css";
import type { Message } from "../services/api";

export default function MessageBubble({ message }: { message: Message }) {
  return (
    <div className={styles.row} data-role={message.role}>
      <div className={`${styles.bubble} ${styles[message.role] ?? ""}`}>
        <p className={styles.content}>{message.content}</p>
      </div>
    </div>
  );
}