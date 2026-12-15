import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { AuthProvider } from "./auth";
import { ThemeProvider } from "./components/theme-provider";
import {
  deleteItinerary,
  getConversationMessages,
  getItinerary,
  listConversations,
  listItineraries,
  requestConversationTitle,
} from "./services/api";
import { changePassword, fetchMe, listUsers, logout } from "./services/auth.api";
import type { ConversationSummary, Itinerary, ItinerarySummary } from "./types";

vi.mock("./services/auth.api", () => ({
  getToken: vi.fn(() => localStorage.getItem("travel-assistant-token")),
  setToken: vi.fn(),
  clearToken: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  fetchMe: vi.fn(),
  changePassword: vi.fn(),
  listUsers: vi.fn(),
  createUser: vi.fn(),
  setUserRole: vi.fn(),
  resetUserPassword: vi.fn(),
  authFetch: vi.fn(),
}));

vi.mock("./services/api", () => ({
  createConversation: vi.fn(),
  sendMessage: vi.fn(),
  deleteItinerary: vi.fn(),
  listItineraries: vi.fn(),
  getItinerary: vi.fn(),
  listConversations: vi.fn().mockResolvedValue([]),
  getConversationMessages: vi.fn(),
  requestConversationTitle: vi.fn(),
  renameConversation: vi.fn(),
}));

const conversation: ConversationSummary = {
  id: "c1",
  itineraryId: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  title: null,
  titleSource: null,
  titleStatus: "pending",
};

const itinerary: Itinerary = {
  id: "itin-1",
  destination: "北京",
  days: 2,
  budget: { amount: 3000, currency: "CNY", scope: "local" },
  status: "draft",
  items: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const itinerarySummary: ItinerarySummary = {
  id: "itin-1",
  status: "draft",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  days: 2,
};

async function renderAs(
  role: "admin" | "user",
  conversations: ConversationSummary[] = [],
  itineraries: ItinerarySummary[] = [],
) {
  vi.mocked(fetchMe).mockResolvedValue({
    id: "1",
    username: role === "admin" ? "root" : "alice",
    role,
  });
  vi.mocked(listConversations).mockResolvedValue(conversations);
  vi.mocked(listItineraries).mockResolvedValue(itineraries);
  vi.mocked(listUsers).mockResolvedValue([]);

  render(
    <ThemeProvider defaultTheme="light">
      <AuthProvider>
        <App />
      </AuthProvider>
    </ThemeProvider>,
  );
  await screen.findByRole("heading", { name: "旅行助手" });
}

/** 聊天主内容是否可见（输入框属于聊天视图；隐藏的常驻 ChatView 不应命中）。 */
function chatInput() {
  return screen.queryByRole("textbox", { name: "旅行需求" });
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  localStorage.setItem("travel-assistant-token", "tok");
});

describe("侧边栏布局与单一视图（US1）", () => {
  it("登录后常驻侧边栏：导航入口、会话列表、底部账户操作", async () => {
    await renderAs("user", [conversation]);

    expect(screen.getByRole("complementary", { name: "侧边栏" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "聊天" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "我的行程" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /继续会话/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建会话" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "修改密码" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "登出" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "明暗切换" })).toBeInTheDocument();
  });

  it("点击修改密码进入独立视图，聊天主内容隐藏但侧边栏仍在", async () => {
    await renderAs("user", [conversation]);
    fireEvent.click(screen.getByRole("button", { name: "修改密码" }));

    expect(await screen.findByRole("heading", { name: "修改密码" })).toBeInTheDocument();
    // 单一当前视图：聊天主内容隐藏，不与改密视图叠置。
    expect(chatInput()).not.toBeInTheDocument();
    // 侧边栏是常驻 chrome，会话列表与「新建会话」不随视图消失。
    expect(screen.getByRole("button", { name: "新建会话" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /继续会话/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.queryByRole("heading", { name: "修改密码" })).not.toBeInTheDocument();
    expect(chatInput()).toBeInTheDocument();
  });

  it("管理员点击用户管理进入独立视图，聊天主内容隐藏", async () => {
    await renderAs("admin");
    fireEvent.click(screen.getByRole("button", { name: "用户管理" }));

    expect(await screen.findByRole("heading", { name: "用户管理" })).toBeInTheDocument();
    expect(chatInput()).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "新建会话" })).toBeInTheDocument();
  });

  it("普通用户不显示用户管理入口（无可达路径）", async () => {
    await renderAs("user");
    expect(screen.queryByRole("button", { name: "用户管理" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "用户管理" })).not.toBeInTheDocument();
    expect(screen.queryByText("用户管理")).not.toBeInTheDocument();
    expect(screen.getByText("当前账号：alice（普通用户）")).toBeInTheDocument();
  });

  it("往返切换：我的行程 → 聊天，聊天视图保留", async () => {
    await renderAs("user");
    fireEvent.click(screen.getByRole("button", { name: "我的行程" }));
    expect(await screen.findByText("暂无行程")).toBeInTheDocument();
    expect(chatInput()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "聊天" }));
    expect(chatInput()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "聊天" })).toHaveAttribute("aria-current", "page");
  });

  it("点击侧边栏会话切换到聊天并打开该会话历史", async () => {
    vi.mocked(getConversationMessages).mockResolvedValue([
      { role: "user", text: "想去杭州看西湖", ts: "2026-12-01T00:00:00.000Z" },
    ]);

    await renderAs("user", [conversation]);
    // 先切到其它视图，验证从侧边栏点会话能回到聊天。
    fireEvent.click(screen.getByRole("button", { name: "我的行程" }));
    expect(await screen.findByText("暂无行程")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /继续会话/ }));
    expect(await screen.findByText("想去杭州看西湖")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "聊天" })).toHaveAttribute("aria-current", "page");
    expect(chatInput()).toBeInTheDocument();
  });

  it("侧边栏「新建会话」切换到聊天并清空至可输入态", async () => {
    await renderAs("user");
    fireEvent.click(screen.getByRole("button", { name: "我的行程" }));
    expect(await screen.findByText("暂无行程")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "新建会话" }));
    });
    expect(chatInput()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "聊天" })).toHaveAttribute("aria-current", "page");
  });
});

describe("我的行程列表与详情（US3）", () => {
  it("侧边栏入口进入列表，点开详情后可返回列表", async () => {
    await renderAs("user", [], [itinerarySummary]);

    fireEvent.click(screen.getByRole("button", { name: "我的行程" }));
    const card = await screen.findByRole("button", { name: /2 天行程/ });
    // 我的行程激活态（详情视图同样视为该入口激活）。
    expect(screen.getByRole("button", { name: "我的行程" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    vi.mocked(getItinerary).mockResolvedValue(itinerary);
    fireEvent.click(card);
    expect(await screen.findByText(/行程 · 北京（2 天）/)).toBeInTheDocument();
    expect(getItinerary).toHaveBeenCalledWith("itin-1");
    expect(screen.getByRole("button", { name: "我的行程" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    fireEvent.click(screen.getByRole("button", { name: "返回列表" }));
    expect(await screen.findByText("2 天行程")).toBeInTheDocument();
    expect(screen.queryByText(/行程 · 北京（2 天）/)).not.toBeInTheDocument();
  });

  it("列表删除行程后，回到聊天不再显示该行程残留卡片", async () => {
    const boundConversation: ConversationSummary = {
      ...conversation,
      id: "c1",
      itineraryId: itinerarySummary.id,
    };
    vi.mocked(getConversationMessages).mockResolvedValue([]);
    vi.mocked(getItinerary).mockResolvedValue(itinerary);
    vi.mocked(deleteItinerary).mockResolvedValue(undefined);

    await renderAs("user", [boundConversation], [itinerarySummary]);

    // 打开会话，聊天内出现行程卡片。
    fireEvent.click(screen.getByRole("button", { name: /继续会话/ }));
    expect(await screen.findByText(/行程 · 北京（2 天）/)).toBeInTheDocument();

    // 在「我的行程」删除该行程。
    fireEvent.click(screen.getByRole("button", { name: "我的行程" }));
    fireEvent.click(await screen.findByRole("button", { name: "删除" }));
    fireEvent.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => expect(deleteItinerary).toHaveBeenCalledWith(itinerarySummary.id));

    // 回到聊天：已删行程的残留卡片被清理。
    fireEvent.click(screen.getByRole("button", { name: "聊天" }));
    expect(chatInput()).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/行程 · 北京（2 天）/)).not.toBeInTheDocument());
  });
});

describe("角色控权与账户操作（US4）", () => {
  it("管理员可见并进入用户管理；普通用户不可达", async () => {
    await renderAs("admin");
    fireEvent.click(screen.getByRole("button", { name: "用户管理" }));
    expect(await screen.findByRole("heading", { name: "用户管理" })).toBeInTheDocument();
    expect(screen.getByText("当前账号：root（管理员）")).toBeInTheDocument();
  });

  it("改密成功后吊销令牌并回到登录页，不残留失效页面", async () => {
    vi.mocked(changePassword).mockResolvedValue(undefined);
    vi.mocked(logout).mockResolvedValue(undefined);

    await renderAs("user");
    fireEvent.click(screen.getByRole("button", { name: "修改密码" }));
    fireEvent.change(await screen.findByLabelText("当前密码"), {
      target: { value: "old-password" },
    });
    fireEvent.change(screen.getByLabelText("新密码"), {
      target: { value: "new-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "确认修改" }));

    expect(await screen.findByRole("heading", { name: "登录" })).toBeInTheDocument();
    expect(changePassword).toHaveBeenCalledWith("old-password", "new-password");
    expect(logout).toHaveBeenCalled();
    // 失效页面（侧边栏 / 改密视图）不再残留。
    expect(screen.queryByRole("complementary", { name: "侧边栏" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "修改密码" })).not.toBeInTheDocument();
  });

  it("登出前通过 keepalive 标题命令离开当前会话，但不等模型完成", async () => {
    vi.mocked(getConversationMessages).mockResolvedValue([
      { role: "user", text: "想去北京", ts: "2026-12-01T00:00:00.000Z" },
    ]);
    vi.mocked(getItinerary).mockResolvedValue(null);
    vi.mocked(requestConversationTitle).mockResolvedValue({
      ...conversation,
      titleStatus: "generating",
    });
    vi.mocked(logout).mockResolvedValue(undefined);

    await renderAs("user", [conversation]);
    fireEvent.click(screen.getByRole("button", { name: /继续会话/ }));
    expect(await screen.findByText("想去北京")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "登出" }));
    await waitFor(() => {
      expect(requestConversationTitle).toHaveBeenCalledWith("c1", { keepalive: true });
      expect(logout).toHaveBeenCalled();
    });
    expect(await screen.findByRole("heading", { name: "登录" })).toBeInTheDocument();
  });
});
