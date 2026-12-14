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

/**
 * 侧边栏会话列表：纵向可滚动，「新建会话」入口固定在上方，
 * 过长列表在自身容器内滚动，不挤压侧边栏底部账户操作区。
 * 会话摘要仅展示日期，不携带行程目的地（隐私约束）。
 */
export default function SessionList({ conversations, activeId, onNew, onOpen }: Props) {
  return (
    <section aria-label="会话列表" className="flex h-full min-h-0 flex-col">
      <Button type="button" variant="outline" className="w-full" onClick={onNew}>
        新建会话
      </Button>

      <ul className="m-0 mt-2 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-0">
        {conversations.map((conversation) => {
          const active = conversation.id === activeId;
          return (
            <li key={conversation.id}>
              <Button
                type="button"
                variant={active ? "default" : "ghost"}
                className="w-full justify-start"
                aria-current={active ? "true" : undefined}
                onClick={() => onOpen(conversation)}
                aria-label={`继续会话 ${formatDate(conversation.createdAt)}`}
              >
                {formatDate(conversation.createdAt)}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
