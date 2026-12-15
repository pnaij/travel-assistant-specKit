import {
  KeyRound,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  UserRoundCog,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ConversationSummary, User, View } from "../../types";
import SessionList from "../SessionList";
import ThemeToggle from "../theme-toggle";
import { Button } from "../ui/button";
import { readSidebarCollapsed, writeSidebarCollapsed } from "./sidebar-preference";

interface Props {
  view: View;
  user: User;
  conversations: ConversationSummary[];
  conversationId: string | null;
  onNavigate: (view: View) => void;
  onNewConversation: () => void;
  onOpenConversation: (conversation: ConversationSummary) => void;
  onRetryTitle: (conversation: ConversationSummary) => void;
  onRename: (conversation: ConversationSummary, title: string) => void;
  onLogout: () => void;
}

/**
 * 左侧边栏（常驻 chrome）：品牌/账号、导航入口、会话列表、底部账户操作。
 * 窄屏（< md）折叠为抽屉 + 遮罩，通过汉堡按钮展开；展开后仍可导航与选择会话。
 */
export default function Sidebar({
  view,
  user,
  conversations,
  conversationId,
  onNavigate,
  onNewConversation,
  onOpenConversation,
  onRetryTitle,
  onRename,
  onLogout,
}: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => readSidebarCollapsed(user.id));
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setCollapsed(readSidebarCollapsed(user.id));
  }, [user.id]);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    writeSidebarCollapsed(user.id, next);
    toggleRef.current?.focus();
  }

  const items: { key: View; label: string; icon: typeof MessageCircle; active: boolean }[] = [
    { key: "chat", label: "聊天", icon: MessageCircle, active: view === "chat" },
    {
      key: "itineraries",
      label: "我的行程",
      icon: MapIcon,
      active: view === "itineraries" || view === "itinerary-detail",
    },
  ];

  const responsiveText = collapsed ? "md:hidden" : "";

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
          collapsed ? "md:w-[72px]" : "md:w-[260px]"
        } ${drawerOpen ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0 flex-1">
            <h1 className="m-0 text-xl font-semibold">旅行助手</h1>
            <p className={`m-0 mt-1 text-sm text-muted-foreground ${responsiveText}`}>
              当前账号：{user.username}（{user.role === "admin" ? "管理员" : "普通用户"}）
            </p>
          </div>
          <button
            ref={toggleRef}
            type="button"
            className="hidden h-9 w-9 items-center justify-center rounded-md border border-transparent bg-transparent p-0 text-foreground hover:bg-accent hover:text-accent-foreground md:inline-flex"
            aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
            aria-expanded={!collapsed}
            aria-controls="app-sidebar"
            title={collapsed ? "展开侧边栏" : "收起侧边栏"}
            onClick={toggleCollapsed}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>

        <nav aria-label="主导航" className="mt-4 flex flex-col gap-1">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <Button
                key={item.key}
                type="button"
                variant={item.active ? "default" : "ghost"}
                className="justify-start gap-2"
                aria-current={item.active ? "page" : undefined}
                title={item.label}
                onClick={() => navigate(item.key)}
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span className={responsiveText}>{item.label}</span>
              </Button>
            );
          })}
        </nav>

        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <SessionList
            compact={collapsed}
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
            onRetryTitle={onRetryTitle}
            onRename={onRename}
          />
        </div>

        <div className="mt-3 flex shrink-0 flex-col gap-2 border-t pt-3">
          <Button
            type="button"
            variant="outline"
            className="justify-start gap-2"
            onClick={() => navigate("change-password")}
          >
            <KeyRound aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className={responsiveText}>修改密码</span>
          </Button>
          {user.role === "admin" ? (
            <Button
              type="button"
              variant="outline"
              className="justify-start gap-2"
              onClick={() => navigate("user-admin")}
            >
              <UserRoundCog aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span className={responsiveText}>用户管理</span>
            </Button>
          ) : null}
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              className="flex-1 justify-start gap-2"
              onClick={onLogout}
            >
              <LogOut aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span className={responsiveText}>登出</span>
            </Button>
            <ThemeToggle />
          </div>
        </div>
      </aside>
    </>
  );
}
