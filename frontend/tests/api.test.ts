import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createConversation, sendMessage } from "../src/services/api";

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
});