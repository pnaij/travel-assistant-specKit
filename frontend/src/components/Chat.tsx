import type { FormEvent } from "react";
import { useState } from "react";

interface Props {
  busy: boolean;
  onSend: (text: string) => void;
}

export default function Chat({ busy, onSend }: Props) {
  const [value, setValue] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const text = value.trim();
    if (!text || busy) return;
    onSend(text);
    setValue("");
  }

  return (
    <form className="chat-input" onSubmit={handleSubmit}>
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="例如：去北京玩 3 天，预算 3000 元"
        disabled={busy}
        aria-label="旅行需求"
      />
      <button type="submit" disabled={busy || !value.trim()}>
        {busy ? "生成中…" : "发送"}
      </button>
    </form>
  );
}