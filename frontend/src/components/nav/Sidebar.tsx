import { Menu, X } from "lucide-react";
import { useState } from "react";
import type { ConversationSummary, Role, View } from "../../types";
import SessionList from "../SessionList";
import ThemeToggle from "../theme-toggle";
import { Button } from "../ui/button";

interface Props {
  view: View;
  username: string;
  role: Role;
  conversations: ConversationSummary[];
  conversationId: string | null;
  onNavigate: (view: View) => void;
  onNewConversation: () => void;
  onOpenConversation: (conversation: ConversationSummary) => void;
  onLogout: () => void;
}

/**
 * 左侧边栏（常驻 chrome）：品牌/账号、导航入口、会话列表、底部账户操作。
 * 窄屏（< md）折叠为抽屉 + 遮罩，通过汉堡按钮展开；展开后仍可导航与选择会话。
 */
export default function Sidebar({
  view,
  username,
  role,
  conversations,
  conversationId,
  onNavigate,
  onNewConversation,
  onOpenConversation,
  onLogout,
}: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const items: { key: View; label: string; active: boolean }[] = [
    { key: "chat", label: "聊天", active: view === "chat" },
    {
      key: "itineraries",
      label: "我的行程",
      active: view === "itineraries" || view === "itinerary-detail",
    },
  ];

  function navigate(next: View) {
    onNavigate(next);
    setDrawerOpen(false);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="fixed left-3 top-3 z-50 md:hidden"
        aria-label={drawerOpen ? "关闭导航" : "打开导航"}
        aria-expanded={drawerOpen}
        aria-controls="app-sidebar"
        onClick={() => setDrawerOpen((open) => !open)}
      >
        {drawerOpen ? <X /> : <Menu />}
      </Button>

      {drawerOpen ? (
        <button
          type="button"
          data-sidebar-overlay
          aria-label="关闭侧边栏"
          className="fixed inset-0 z-30 cursor-default bg-black/40 md:hidden"
          onClick={() => setDrawerOpen(false)}
        />
      ) : null}

      <aside
        id="app-sidebar"
        aria-label="侧边栏"
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] max-w-[85vw] flex-col border-r bg-card px-3 py-4 transition-transform duration-200 md:sticky md:inset-auto md:top-0 md:z-0 md:h-screen md:max-w-none md:shrink-0 md:translate-x-0 ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="px-1">
          <h1 className="m-0 text-xl font-semibold">旅行助手</h1>
          <p className="m-0 mt-1 text-sm text-muted-foreground">
            当前账号：{username}（{role === "admin" ? "管理员" : "普通用户"}）
          </p>
        </div>

        <nav aria-label="主导航" className="mt-4 flex flex-col gap-1">
          {items.map((item) => (
            <Button
              key={item.key}
              type="button"
              variant={item.active ? "default" : "ghost"}
              className="justify-start"
              aria-current={item.active ? "page" : undefined}
              onClick={() => navigate(item.key)}
            >
              {item.label}
            </Button>
          ))}
        </nav>

        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <SessionList
            conversations={conversations}
            activeId={conversationId}
            onNew={() => {
              onNewConversation();
              setDrawerOpen(false);
            }}
            onOpen={(conversation) => {
              onOpenConversation(conversation);
              setDrawerOpen(false);
            }}
          />
        </div>

        <div className="mt-3 flex shrink-0 flex-col gap-2 border-t pt-3">
          <Button
            type="button"
            variant="outline"
            className="justify-start"
            onClick={() => navigate("change-password")}
          >
            修改密码
          </Button>
          {role === "admin" ? (
            <Button
              type="button"
              variant="outline"
              className="justify-start"
              onClick={() => navigate("user-admin")}
            >
              用户管理
            </Button>
          ) : null}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              className="flex-1 justify-start"
              onClick={onLogout}
            >
              登出
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </aside>
    </>
  );
}
