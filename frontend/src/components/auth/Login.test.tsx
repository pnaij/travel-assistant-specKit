import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import { AuthProvider } from "../../auth";
import { fetchMe, login } from "../../services/auth.api";
import { ThemeProvider } from "../theme-provider";
import Login from "./Login";

vi.mock("../../services/auth.api", () => ({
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

vi.mock("../../services/api", () => ({
  createConversation: vi.fn(),
  sendMessage: vi.fn(),
  deleteItinerary: vi.fn(),
  listItineraries: vi.fn(),
  getItinerary: vi.fn(),
  listConversations: vi.fn().mockResolvedValue([]),
  getConversationMessages: vi.fn(),
}));

function renderApp() {
  return render(
    <ThemeProvider defaultTheme="light">
      <AuthProvider>
        <App />
      </AuthProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe("登录表单与登录门控（US1）", () => {
  it("未登录时渲染登录页（门控）", async () => {
    renderApp();
    expect(await screen.findByRole("heading", { name: "登录" })).toBeInTheDocument();
    expect(screen.getByLabelText("用户名")).toBeInTheDocument();
    expect(screen.getByLabelText("密码")).toBeInTheDocument();
  });

  it("已登录时渲染聊天界面（不显示登录页）", async () => {
    localStorage.setItem("travel-assistant-token", "tok");
    vi.mocked(fetchMe).mockResolvedValue({ id: "1", username: "alice", role: "user" });

    renderApp();
    expect(await screen.findByRole("heading", { name: "旅行助手" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "登录" })).not.toBeInTheDocument();
  });

  it("登录成功时以账号密码调用登录", async () => {
    vi.mocked(login).mockResolvedValue({
      token: "tok",
      user: { id: "1", username: "alice", role: "user" },
    });

    render(
      <AuthProvider>
        <Login />
      </AuthProvider>,
    );

    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "secret-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    await waitFor(() => expect(login).toHaveBeenCalledWith("alice", "secret-pass"));
  });

  it("登录失败时显示服务端错误提示", async () => {
    vi.mocked(login).mockRejectedValue(new Error("用户名或密码错误。"));

    render(
      <AuthProvider>
        <Login />
      </AuthProvider>,
    );

    fireEvent.change(screen.getByLabelText("用户名"), { target: { value: "alice" } });
    fireEvent.change(screen.getByLabelText("密码"), { target: { value: "wrong-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "登录" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("用户名或密码错误。");
  });
});
