import { useCallback, useRef, useState } from "react";
import { useAuth } from "./auth";
import UserAdmin from "./components/admin/UserAdmin";
import ChangePassword from "./components/auth/ChangePassword";
import Login from "./components/auth/Login";
import Sidebar from "./components/nav/Sidebar";
import type { ConversationSummary, View } from "./types";
import ChatView, { type ChatViewHandle, type ChatViewState } from "./views/ChatView";
import ItinerariesView from "./views/ItinerariesView";
import ItineraryDetailView from "./views/ItineraryDetailView";

export default function App() {
  const { user, loading, logout } = useAuth();
  const [view, setView] = useState<View>("chat");
  const [selectedItineraryId, setSelectedItineraryId] = useState<string | null>(null);
  // 会话列表与当前选中会话由 App 单点持有，供侧边栏渲染；聊天页内部状态仍自持。
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const chatRef = useRef<ChatViewHandle>(null);

  const handleChatStateChange = useCallback((state: ChatViewState) => {
    setConversations(state.conversations);
    setConversationId(state.conversationId);
  }, []);

  function navigate(next: View) {
    if (next !== view) void chatRef.current?.leaveConversation();
    if (next !== "itinerary-detail") setSelectedItineraryId(null);
    setView(next);
  }

  function openItinerary(id: string) {
    setSelectedItineraryId(id);
    setView("itinerary-detail");
  }

  function openConversation(conversation: ConversationSummary) {
    navigate("chat");
    chatRef.current?.openConversation(conversation);
  }

  function newConversation() {
    navigate("chat");
    chatRef.current?.newConversation();
  }

  /** 行程删除成功后同步清理聊天内的残留卡片（FR-007 边例）。 */
  const clearDeletedItinerary = useCallback((id: string) => {
    chatRef.current?.clearItinerary(id);
  }, []);

  const retryConversationTitle = useCallback((conversation: ConversationSummary) => {
    void chatRef.current?.retryTitle(conversation.id);
  }, []);

  const renameConversationTitle = useCallback(
    (conversation: ConversationSummary, title: string) => {
      void chatRef.current?.renameTitle(conversation.id, title);
    },
    [],
  );

  async function handleLogout() {
    await chatRef.current?.leaveConversation({ keepalive: true });
    await logout();
  }

  if (loading) return null;
  if (!user) return <Login />;

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar
        view={view}
        user={user}
        conversations={conversations}
        conversationId={conversationId}
        onNavigate={navigate}
        onNewConversation={newConversation}
        onOpenConversation={openConversation}
        onRetryTitle={retryConversationTitle}
        onRename={renameConversationTitle}
        onLogout={() => void handleLogout()}
      />

      {/* 主内容区：一次只渲染一个当前视图；聊天视图常驻挂载，仅用 hidden 隐藏以保活。 */}
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="mx-auto w-full max-w-[880px] px-4 pb-16 pt-16 md:pt-6">
          <div hidden={view !== "chat"}>
            <ChatView ref={chatRef} onStateChange={handleChatStateChange} />
          </div>

          {view === "itineraries" ? (
            <ItinerariesView onOpen={openItinerary} onDeleted={clearDeletedItinerary} />
          ) : null}

          {view === "itinerary-detail" && selectedItineraryId ? (
            <ItineraryDetailView
              itineraryId={selectedItineraryId}
              onBack={() => navigate("itineraries")}
              onDeleted={clearDeletedItinerary}
            />
          ) : null}

          {view === "change-password" ? <ChangePassword onClose={() => navigate("chat")} /> : null}

          {view === "user-admin" && user.role === "admin" ? <UserAdmin currentUser={user} /> : null}
        </div>
      </main>
    </div>
  );
}
