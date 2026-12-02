import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createConversation, sendMessage } from "../src/services/api";

describe("api client", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates a conversation", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ conversation_id: "c1", status: "active", created_at: "" }),
    });

    const result = await createConversation();

    expect(result.conversation_id).toBe("c1");
  });

  it("sends a message and returns the assistant reply", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        message: { id: "m1", role: "assistant", content: "请问您的出发日期？", created_at: "" },
        itinerary: null,
      }),
    });

    const result = await sendMessage("c1", "去东京");

    expect(result.message.content).toBe("请问您的出发日期？");
  });

  it("throws an ApiError with the mapped backend error", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: { code: "LLM_DOWN", message: "上游服务不可用" } }),
    });

    await expect(sendMessage("c1", "去东京")).rejects.toMatchObject({
      name: "ApiError",
      code: "LLM_DOWN",
      status: 500,
      message: "上游服务不可用",
    });
    expect(ApiError).toBeTruthy();
  });
});