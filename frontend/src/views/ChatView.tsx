import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import Chat from "../components/Chat";
import ItineraryView from "../components/ItineraryView";
import MessageBody from "../components/MessageBody";
import {
  createConversation,
  deleteItinerary,
  getConversationMessages,
  getItinerary,
  listConversations,
  sendMessage,
} from "../services/api";
import type { ConversationSummary, GenerationPhase, Itinerary } from "../types";

interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
}

/** 上报给 App 的会话可见状态（侧边栏展示列表与当前选中态）。 */
export interface ChatViewState {
  conversations: ConversationSummary[];
  conversationId: string | null;
}

/** 供侧边栏驱动的会话操作入口。 */
export interface ChatViewHandle {
  openConversation: (summary: ConversationSummary) => void;
  newConversation: () => void;
  /** 行程被删除后清理聊天内的残留卡片（仅当当前展示的正是该行程）。 */
  clearItinerary: (id: string) => void;
}

interface Props {
  /** 会话列表或当前选中会话变化时上报，App 用于渲染侧边栏。 */
  onStateChange?: (state: ChatViewState) => void;
}

/**
 * 聊天主视图：消息流 + 行程卡片 + 输入框。
 * 由 App 常驻挂载（非激活视图时用 `hidden` 隐藏而非卸载），
 * 以保证切换到其它视图再返回后，会话/消息/流式状态不丢失。
 * 会话列表由侧边栏承载，本组件通过回调上报列表与选中态，并暴露命令式入口。
 */
const ChatView = forwardRef<ChatViewHandle, Props>(function ChatView({ onStateChange }, ref) {
  const messageId = useRef(0);
  /** 每轮生成的打断控制器；新一轮覆盖旧引用。 */
  const abortRef = useRef<AbortController | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [streaming, setStreaming] = useState("");
  const [itinerary, setItinerary] = useState<Itinerary | null>(null);
  const [phase, setPhase] = useState<GenerationPhase>("idle");

  const nextMessageId = useCallback(() => {
    messageId.current += 1;
    return `msg-${messageId.current}`;
  }, []);

  const refreshConversations = useCallback(async () => {
    try {
      setConversations(await listConversations());
    } catch {
      // 会话列表加载失败不阻塞聊天主流程。
    }
  }, []);

  useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);

  // 会话列表/选中态变化时上报给 App（侧边栏数据源）。
  useEffect(() => {
    onStateChange?.({ conversations, conversationId });
  }, [conversations, conversationId, onStateChange]);

  const handleNewConversation = useCallback(() => {
    setConversationId(null);
    setMessages([]);
    setStreaming("");
    setItinerary(null);
  }, []);

  const handleOpenConversation = useCallback(
    async (summary: ConversationSummary) => {
      try {
        const history = await getConversationMessages(summary.id);
        setConversationId(summary.id);
        setMessages(
          history.map((message) => ({
            id: nextMessageId(),
            role: message.role,
            text: message.text,
          })),
        );
        setStreaming("");
        setItinerary(summary.itineraryId ? await getItinerary(summary.itineraryId) : null);
      } catch (err) {
        setStreaming((err as Error).message);
      }
    },
    [nextMessageId],
  );

  /** 行程被删除后移除聊天内的残留卡片（避免回到聊天仍显示已删行程）。 */
  const handleClearItinerary = useCallback((id: string) => {
    setItinerary((current) => (current?.id === id ? null : current));
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      openConversation: (summary) => {
        void handleOpenConversation(summary);
      },
      newConversation: () => handleNewConversation(),
      clearItinerary: (id) => handleClearItinerary(id),
    }),
    [handleClearItinerary, handleNewConversation, handleOpenConversation],
  );

  async function handleSend(text: string) {
    if (phase !== "idle") return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase("thinking");
    setStreaming("");
    const history: Message[] = [...messages, { id: nextMessageId(), role: "user" as const, text }];
    setMessages(history);

    let assistant = "";

    try {
      const isNewConversation = conversationId === null;
      if (isNewConversation) {
        setItinerary(null);
      }
      const id = conversationId ?? (await createConversation());
      setConversationId(id);
      if (isNewConversation) void refreshConversations();

      await sendMessage(
        id,
        text,
        {
          onToken: (delta) => {
            assistant += delta;
            setStreaming(assistant);
            setPhase("streaming");
          },
          onItinerary: (next) => setItinerary(next),
          onError: (message) => {
            const suffix = assistant ? "\n" : "";
            assistant = `${assistant}${suffix}${message}`;
            setStreaming(assistant);
          },
          onDone: (itineraryId) => {
            if (itineraryId === null) setItinerary(null);
          },
        },
        { signal: controller.signal },
      );

      setMessages([...history, { id: nextMessageId(), role: "assistant", text: assistant }]);
      setStreaming("");
    } catch (err) {
      if (controller.signal.aborted) {
        // 用户主动打断：已生成部分落定为助手消息（为空则不追加），不展示错误。
        if (assistant) {
          setMessages([...history, { id: nextMessageId(), role: "assistant", text: assistant }]);
        }
        setStreaming("");
      } else {
        setStreaming((err as Error).message);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setPhase("idle");
    }
  }

  /** 打断当前生成：中止 fetch，后续收敛由 handleSend 的 aborted 分支完成。 */
  const handleInterrupt = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  function handleDeleteItinerary(id: string) {
    setItinerary(null);
    void deleteItinerary(id).catch(() => {
      // 数据已 fail-open 但 UI 已消失：前端不再为删除失败弹错。
    });
  }

  return (
    <section aria-label="聊天" className="flex flex-col gap-5">
      <div className="flex flex-col gap-3" aria-live="polite">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {message.role === "assistant" ? (
              <div className="max-w-[78%] rounded-xl border bg-card px-4 py-3">
                <MessageBody text={message.text} />
              </div>
            ) : (
              <div className="max-w-[78%] whitespace-pre-wrap rounded-xl bg-primary px-4 py-2.5 leading-relaxed text-primary-foreground">
                {message.text}
              </div>
            )}
          </div>
        ))}
        {streaming ? (
          <div className="flex justify-start">
            <div className="max-w-[78%] rounded-xl border bg-card px-4 py-3">
              <MessageBody text={streaming} />
            </div>
          </div>
        ) : null}
        {phase === "thinking" ? (
          <div className="flex justify-start">
            <output className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
              思考中
            </output>
          </div>
        ) : null}
      </div>

      {itinerary ? <ItineraryView itinerary={itinerary} onDelete={handleDeleteItinerary} /> : null}

      <Chat
        busy={phase !== "idle"}
        onSend={handleSend}
        onInterrupt={handleInterrupt}
        hasItinerary={itinerary !== null}
      />
    </section>
  );
});

export default ChatView;
