import { beforeEach, describe, expect, it, vi } from "vitest";
import { renameConversation, requestConversationTitle, retryConversationTitle } from "./api";
import { authFetch } from "./auth.api";

vi.mock("./auth.api", () => ({
  authFetch: vi.fn(),
  getToken: vi.fn(),
  setToken: vi.fn(),
  clearToken: vi.fn(),
}));

const summary = {
  id: "c1",
  itineraryId: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  title: "北京三日游",
  titleSource: "auto",
  titleStatus: "ready",
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("会话标题 API 客户端", () => {
  it("requestConversationTitle 使用 POST 并透传 keepalive，解析 summary", async () => {
    vi.mocked(authFetch).mockResolvedValue(jsonResponse(202, { summary }));

    const result = await requestConversationTitle("c1", { keepalive: true });
    expect(result).toEqual(summary);
    expect(authFetch).toHaveBeenCalledWith("/api/conversations/c1/title", {
      method: "POST",
      keepalive: true,
    });
  });

  it("renameConversation 使用 PUT 与 JSON 标题", async () => {
    vi.mocked(authFetch).mockResolvedValue(jsonResponse(200, { summary }));

    const result = await renameConversation("c1", "我的云南行程");
    expect(result).toEqual(summary);
    expect(authFetch).toHaveBeenCalledWith("/api/conversations/c1/title", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "我的云南行程" }),
    });
  });

  it("retryConversationTitle 复用 POST 命令", async () => {
    vi.mocked(authFetch).mockResolvedValue(jsonResponse(202, { summary }));
    await expect(retryConversationTitle("c1")).resolves.toMatchObject({ id: "c1" });
    expect(authFetch).toHaveBeenCalledWith("/api/conversations/c1/title", {
      method: "POST",
      keepalive: undefined,
    });
  });
});
