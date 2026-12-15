import { MessageSquare, Pencil, RefreshCw } from "lucide-react";
import { useState } from "react";
import type { ConversationSummary } from "../../types";
import { Button } from "../ui/button";

interface Props {
  conversations: ConversationSummary[];
  activeId: string | null;
  onNew: () => void;
  onOpen: (conversation: ConversationSummary) => void;
  onRetryTitle?: (conversation: ConversationSummary) => void;
  onRename?: (conversation: ConversationSummary, title: string) => void | Promise<void>;
  compact?: boolean;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "会话" : date.toLocaleDateString("zh-CN");
}

function displayText(conversation: ConversationSummary): string {
  return conversation.title ?? formatDate(conversation.createdAt);
}

function accessibleName(conversation: ConversationSummary): string {
  return `继续会话 ${displayText(conversation)}`;
}

/**
 * 侧边栏会话列表：纵向可滚动，「新建会话」入口固定在上方，
 * 过长列表在自身容器内滚动，不挤压侧边栏底部账户操作区。
 * 会话列表：展示标题或日期回退，负责生成中/失败状态与重试、人工改名。
 * 标题只来自 ConversationSummary，不携带行程目的地等敏感明文。
 */
export default function SessionList({
  conversations,
  activeId,
  onNew,
  onOpen,
  onRetryTitle,
  onRename,
  compact = false,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  function startRename(conversation: ConversationSummary) {
    setEditingId(conversation.id);
    setDraft(conversation.title ?? "");
  }

  async function saveRename(conversation: ConversationSummary) {
    const next = draft.trim();
    if (!next || !onRename) return;
    await onRename(conversation, next);
    setEditingId(null);
    setDraft("");
  }

  return (
    <section aria-label="会话列表" className="flex h-full min-h-0 flex-col">
      <Button type="button" variant="outline" className="w-full" onClick={onNew}>
        新建会话
      </Button>

      <ul className="m-0 mt-2 flex min-h-0 flex-1 list-none flex-col gap-1 overflow-y-auto p-0">
        {conversations.map((conversation) => {
          const active = conversation.id === activeId;
          const isEditing = editingId === conversation.id;
          return (
            <li key={conversation.id} className="min-w-0">
              {isEditing ? (
                <div className="flex flex-col gap-1 rounded-md border bg-card p-2">
                  <label
                    className="text-xs text-muted-foreground"
                    htmlFor={`title-${conversation.id}`}
                  >
                    编辑会话标题
                  </label>
                  <input
                    id={`title-${conversation.id}`}
                    className="min-w-0 rounded border bg-background px-2 py-1 text-sm"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => saveRename(conversation)}
                    >
                      保存
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditingId(null)}
                    >
                      取消
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  <Button
                    type="button"
                    variant={active ? "default" : "ghost"}
                    className="w-full justify-start gap-2"
                    aria-current={active ? "true" : undefined}
                    onClick={() => onOpen(conversation)}
                    aria-label={accessibleName(conversation)}
                    title={displayText(conversation)}
                  >
                    <MessageSquare aria-hidden="true" className="h-4 w-4 shrink-0" />
                    <span
                      className={`min-w-0 flex-1 truncate text-left ${compact ? "md:hidden" : ""}`}
                    >
                      {displayText(conversation)}
                    </span>
                  </Button>

                  {conversation.titleStatus === "generating" ? (
                    <span className="px-2 text-xs text-muted-foreground">正在生成标题…</span>
                  ) : null}

                  {conversation.titleStatus === "failed" ? (
                    <div className="flex items-center gap-1 px-1">
                      <span className="min-w-0 flex-1 text-xs text-destructive">标题待生成</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label="重试生成标题"
                        title="重试生成标题"
                        onClick={() => onRetryTitle?.(conversation)}
                      >
                        <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : null}

                  {conversation.title && onRename ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="mx-1 justify-start gap-2"
                      aria-label={`编辑会话标题 ${conversation.title}`}
                      title={`编辑会话标题 ${conversation.title}`}
                      onClick={() => startRename(conversation)}
                    >
                      <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                      <span className={compact ? "md:hidden" : ""}>重命名</span>
                    </Button>
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
