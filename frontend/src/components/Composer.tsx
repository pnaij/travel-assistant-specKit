import type { KeyboardEvent, KeyboardEventHandler } from "react";
import styles from "./Composer.module.css";

export default function Composer({
  draft,
  onDraftChange,
  onSend,
  disabled = false,
}: {
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: () => void;
  disabled?: boolean;
}) {
  const canSend = !disabled && draft.trim().length > 0;

  function submit() {
    if (!canSend) return;
    onSend();
  }

  const handleKeyDown: KeyboardEventHandler<HTMLTextAreaElement> = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <textarea
        className={styles.input}
        value={draft}
        onChange={(event) => onDraftChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="描述你的出行计划…"
        aria-label="消息输入"
        rows={1}
        disabled={disabled}
      />
      <button type="submit" className={styles.send} disabled={!canSend}>
        发送
      </button>
    </form>
  );
}