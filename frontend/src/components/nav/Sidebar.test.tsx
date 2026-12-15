import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ConversationSummary, User } from "../../types";
import { ThemeProvider } from "../theme-provider";
import Sidebar from "./Sidebar";

const conversations: ConversationSummary[] = [
  {
    id: "c1",
    itineraryId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    title: null,
    titleSource: null,
    titleStatus: "pending",
  },
  {
    id: "c2",
    itineraryId: null,
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    title: null,
    titleSource: null,
    titleStatus: "pending",
  },
];

function renderSidebar(overrides: Partial<ComponentProps<typeof Sidebar>> = {}) {
  const user: User = { id: "u1", username: "alice", role: "user" };
  const props: ComponentProps<typeof Sidebar> = {
    view: "chat",
    user,
    conversations,
    conversationId: null,
    onNavigate: vi.fn(),
    onNewConversation: vi.fn(),
    onOpenConversation: vi.fn(),
    onRetryTitle: vi.fn(),
    onRename: vi.fn(),
    onLogout: vi.fn(),
    ...overrides,
  };
  render(
    <ThemeProvider defaultTheme="light">
      <Sidebar {...props} />
    </ThemeProvider>,
  );
  return props;
}

describe("Sidebar（US1：左侧边栏）", () => {
  it("渲染品牌/当前账号、聊天与我的行程入口，并高亮当前视图", () => {
    renderSidebar({ view: "chat" });

    expect(screen.getByRole("complementary", { name: "侧边栏" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "旅行助手" })).toBeInTheDocument();
    expect(screen.getByText("当前账号：alice（普通用户）")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: "聊天" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "我的行程" })).not.toHaveAttribute("aria-current");
  });

  it("行程详情视图时「我的行程」仍高亮", () => {
    renderSidebar({ view: "itinerary-detail" });
    expect(screen.getByRole("button", { name: "我的行程" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("button", { name: "聊天" })).not.toHaveAttribute("aria-current");
  });

  it("点击入口回调 onNavigate(view)", () => {
    const props = renderSidebar({ view: "chat" });

    fireEvent.click(screen.getByRole("button", { name: "我的行程" }));
    expect(props.onNavigate).toHaveBeenCalledWith("itineraries");

    fireEvent.click(screen.getByRole("button", { name: "聊天" }));
    expect(props.onNavigate).toHaveBeenCalledWith("chat");
  });

  it("渲染会话列表与新建会话，点击分别回调", () => {
    const props = renderSidebar({ view: "chat", conversations, conversationId: "c1" });

    expect(screen.getByRole("button", { name: "新建会话" })).toBeInTheDocument();
    const sessionButtons = screen.getAllByRole("button", { name: /继续会话/ });
    expect(sessionButtons).toHaveLength(2);
    // 当前会话高亮。
    expect(sessionButtons[0]).toHaveAttribute("aria-current", "true");

    fireEvent.click(sessionButtons[1] as HTMLElement);
    expect(props.onOpenConversation).toHaveBeenCalledWith(conversations[1]);

    fireEvent.click(screen.getByRole("button", { name: "新建会话" }));
    expect(props.onNewConversation).toHaveBeenCalled();
  });

  it("底部账户操作：全用户可见修改密码/登出/主题切换，普通用户无用户管理", () => {
    const props = renderSidebar();

    expect(screen.getByRole("button", { name: "修改密码" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "登出" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "明暗切换" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "用户管理" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "修改密码" }));
    expect(props.onNavigate).toHaveBeenCalledWith("change-password");
    fireEvent.click(screen.getByRole("button", { name: "登出" }));
    expect(props.onLogout).toHaveBeenCalled();
  });

  it("管理员额外可见用户管理入口", () => {
    const props = renderSidebar({
      user: { id: "u2", username: "root", role: "admin" },
    });
    fireEvent.click(screen.getByRole("button", { name: "用户管理" }));
    expect(props.onNavigate).toHaveBeenCalledWith("user-admin");
  });

  it("窄屏抽屉：汉堡按钮展开/收起，展开后仍可导航并自动收起", () => {
    const props = renderSidebar({ view: "chat" });

    const openButton = screen.getByRole("button", { name: "打开导航" });
    expect(openButton).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector("[data-sidebar-overlay]")).toBeNull();

    fireEvent.click(openButton);
    expect(screen.getByRole("button", { name: "关闭导航" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(document.querySelector("[data-sidebar-overlay]")).not.toBeNull();

    // 抽屉展开后仍可切换视图，点击后抽屉收起。
    fireEvent.click(screen.getByRole("button", { name: "我的行程" }));
    expect(props.onNavigate).toHaveBeenCalledWith("itineraries");
    expect(screen.getByRole("button", { name: "打开导航" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(document.querySelector("[data-sidebar-overlay]")).toBeNull();
  });

  it("桌面展开/收起由用户偏好驱动，展开控件有 aria-expanded/controls 且可往返", () => {
    localStorage.setItem("travel-assistant-sidebar-collapsed:u1", "true");
    renderSidebar();

    const collapsedButton = screen.getByRole("button", { name: "展开侧边栏" });
    expect(collapsedButton).toHaveAttribute("aria-expanded", "false");
    expect(collapsedButton).toHaveAttribute("aria-controls", "app-sidebar");

    fireEvent.click(collapsedButton);
    expect(screen.getByRole("button", { name: "收起侧边栏" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(localStorage.getItem("travel-assistant-sidebar-collapsed:u1")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "收起侧边栏" }));
    expect(screen.getByRole("button", { name: "展开侧边栏" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(localStorage.getItem("travel-assistant-sidebar-collapsed:u1")).toBe("true");
  });
});
