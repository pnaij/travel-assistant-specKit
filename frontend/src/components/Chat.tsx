import type { FormEvent } from "react";
import { useState } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

interface Props {
  /** 是否有进行中的生成（`phase !== "idle"`）。 */
  busy: boolean;
  onSend: (text: string) => void;
  /** 打断当前生成。 */
  onInterrupt: () => void;
  /** 是否已有行程：有行程时把占位文案切为「继续调整行程」引导反馈。 */
  hasItinerary?: boolean;
}

const REQUEST_PLACEHOLDER = "例如：去北京玩 3 天，预算 3000 元";
const FEEDBACK_PLACEHOLDER = "继续调整行程，如：把第二天的酒店换成更便宜、离地铁近的";

export default function Chat({ busy, onSend, onInterrupt, hasItinerary = false }: Props) {
  const [value, setValue] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const text = value.trim();
    if (!text || busy) return;
    onSend(text);
    setValue("");
  }

  return (
    <form className="flex gap-2" onSubmit={handleSubmit}>
      <Input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={hasItinerary ? FEEDBACK_PLACEHOLDER : REQUEST_PLACEHOLDER}
        disabled={busy}
        aria-label="旅行需求"
        className="flex-1"
      />
      {busy ? (
        <Button type="button" variant="destructive" onClick={onInterrupt}>
          打断
        </Button>
      ) : (
        <Button type="submit" disabled={!value.trim()}>
          发送
        </Button>
      )}
    </form>
  );
}
