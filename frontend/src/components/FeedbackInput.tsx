import type { FormEvent } from "react";
import { useState } from "react";

interface Props {
  busy: boolean;
  onSubmit: (text: string) => void;
}

export default function FeedbackInput({ busy, onSubmit }: Props) {
  const [value, setValue] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const text = value.trim();
    if (!text || busy) return;
    onSubmit(text);
    setValue("");
  }

  return (
    <form className="feedback-input" onSubmit={handleSubmit}>
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="对行程提要求，如：把第二天的酒店换成更便宜、离地铁近的"
        disabled={busy}
        aria-label="行程反馈"
      />
      <button type="submit" disabled={busy || !value.trim()}>
        调整
      </button>
    </form>
  );
}