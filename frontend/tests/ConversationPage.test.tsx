import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ConversationPage from "../src/pages/ConversationPage";
import { ApiError, createConversation, saveItinerary, sendMessage } from "../src/services/api";
import type { Itinerary, SendMessageResult } from "../src/services/api";

vi.mock("../src/services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/api")>();
  return {
    ...actual,
    createConversation: vi.fn(),
    sendMessage: vi.fn(),
    saveItinerary: vi.fn(),
    exportItinerary: vi.fn(),
    downloadText: vi.fn(),
  };
});

const createConversationMock = vi.mocked(createConversation);
const sendMessageMock = vi.mocked(sendMessage);
const saveItineraryMock = vi.mocked(saveItinerary);

const itinerary: Itinerary = {
  id: "i1",
  destination: "东京",
  start_date: "2026-12-10",
  end_date: "2026-12-14",
  travelers: 2,
  status: "draft",
  days: [{ date: "2026-12-10", accommodation: null, activities: [{ name: "浅草寺", type: "attraction", start_time: "09:00", end_time: "11:00" }] }],
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ConversationPage", () => {
  it("shows the empty state before any message", () => {
    render(<ConversationPage />);
    expect(screen.getByText(/开始规划你的旅程/)).toBeTruthy();
  });

  it("disables the composer while waiting, then shows the reply", async () => {
    createConversationMock.mockResolvedValue({ conversation_id: "c1", status: "active", created_at: "" });
    let resolveSend!: (value: SendMessageResult) => void;
    sendMessageMock.mockReturnValue(new Promise<SendMessageResult>((resolve) => (resolveSend = resolve)));

    render(<ConversationPage />);
    fireEvent.change(screen.getByLabelText("消息输入"), { target: { value: "去东京" } });
    fireEvent.click(screen.getByText("发送"));

    await waitFor(() => expect(sendMessageMock).toHaveBeenCalledWith("c1", "去东京"));
    expect((screen.getByText("发送") as HTMLButtonElement).disabled).toBe(true);

    resolveSend({
      message: { id: "m1", role: "assistant", content: "请问出发日期？", created_at: "" },
      itinerary: null,
    });
    await waitFor(() => expect(screen.getByText("请问出发日期？")).toBeTruthy());
  });

  it("shows a readable error when sending fails", async () => {
    createConversationMock.mockResolvedValue({ conversation_id: "c1", status: "active", created_at: "" });
    sendMessageMock.mockRejectedValue(new ApiError("LLM_DOWN", "服务暂时不可用，请稍后重试", 500));

    render(<ConversationPage />);
    fireEvent.change(screen.getByLabelText("消息输入"), { target: { value: "去东京" } });
    fireEvent.click(screen.getByText("发送"));

    await waitFor(() => expect(screen.getByText("服务暂时不可用，请稍后重试")).toBeTruthy());
  });

  it("renders the itinerary returned by send", async () => {
    createConversationMock.mockResolvedValue({ conversation_id: "c1", status: "active", created_at: "" });
    sendMessageMock.mockResolvedValue({
      message: { id: "m1", role: "assistant", content: "行程已生成", created_at: "" },
      itinerary,
    });

    render(<ConversationPage />);
    fireEvent.change(screen.getByLabelText("消息输入"), { target: { value: "去东京" } });
    fireEvent.click(screen.getByText("发送"));

    await waitFor(() => expect(screen.getByText("浅草寺")).toBeTruthy());
    expect(screen.getByText("东京")).toBeTruthy();
  });

  it("shows a toast when the itinerary is saved", async () => {
    createConversationMock.mockResolvedValue({ conversation_id: "c1", status: "active", created_at: "" });
    sendMessageMock.mockResolvedValue({
      message: { id: "m1", role: "assistant", content: "行程已生成", created_at: "" },
      itinerary,
    });
    saveItineraryMock.mockResolvedValue({ status: "saved" });

    render(<ConversationPage />);
    fireEvent.change(screen.getByLabelText("消息输入"), { target: { value: "去东京" } });
    fireEvent.click(screen.getByText("发送"));
    await waitFor(() => expect(screen.getByText("浅草寺")).toBeTruthy());

    fireEvent.click(screen.getByText("保存行程"));
    await waitFor(() => expect(screen.getByText("行程已保存")).toBeTruthy());
  });
});