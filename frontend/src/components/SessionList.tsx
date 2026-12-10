import type { ConversationSummary } from "../types";
import { Button } from "./ui/button";

interface Props {
  conversations: ConversationSummary[];
  activeId: string | null;
  onNew: () => void;
  onOpen: (conversation: ConversationSummary) => void;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "会话" : date.toLocaleDateString("zh-CN");
}

export default function SessionList({ conversations, activeId, onNew, onOpen }: Props) {
  return (
    <section aria-label="会话列表" className="mb-4">
      <div className="flex items-center gap-2">
        <Button type="button" variant={activeId === null ? "default" : "outline"} onClick={onNew}>
          新建会话
        </Button>
      </div>

      {conversations.length > 0 ? (
        <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
          {conversations.map((conversation) => (
            <li key={conversation.id}>
              <Button
                type="button"
                variant={conversation.id === activeId ? "default" : "outline"}
                onClick={() => onOpen(conversation)}
                aria-label={`继续会话 ${formatDate(conversation.createdAt)}`}
              >
                {formatDate(conversation.createdAt)}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
