import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createConversation,
  getConversationMessages,
  getItinerary,
  listConversations,
  requestConversationTitle,
  sendMessage,
} from "../services/api";
import type { ConversationSummary, Itinerary } from "../types";
import ChatView, { type ChatViewHandle } from "./ChatView";

vi.mock("../services/api", () => ({
  createConversation: vi.fn(),
  sendMessage: vi.fn(),
  deleteItinerary: vi.fn(),
  getConversationMessages: vi.fn(),
  getItinerary: vi.fn(),
  listConversations: vi.fn(),
  requestConversationTitle: vi.fn(),
  renameConversation: vi.fn(),
}));

/** 断言「打断」期间不出现用户可见的错误提示（打断是主动行为，不是故障）。 */
const ERROR_HINTS = /外部服务|请求失败|不可用/;

function sendText(text: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "旅行需求" }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "发送" }));
}

/** 消息输出区（带 aria-live 的容器），用于断言正文是否落定为消息。 */
function messageList(container: HTMLElement): HTMLElement {
  const list = container.querySelector('[aria-live="polite"]');
  if (!list) throw new Error("消息输出区未渲染");
  return list as HTMLElement;
}

/** 模拟「流式输出到一半后一直挂起，直到 signal 被中止再 reject」的 sendMessage。 */
function mockStreamUntilAbort(tokens: string[]) {
  vi.mocked(sendMessage).mockImplementation(async (_id, _text, handlers, options = {}) => {
    for (const token of tokens) handlers.onToken?.(token);
    await new Promise<void>((_resolve, reject) => {
      const signal = options.signal;
      if (!signal) return;
      signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), {
        once: true,
      });
    });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listConversations).mockResolvedValue([]);
  vi.mocked(createConversation).mockResolvedValue("c1");
});

describe("ChatView（US2：思考中与打断）", () => {
  it("发送后先显示「思考中」，收到首个正文后切换为正文", async () => {
    let emitToken: (delta: string) => void = () => {};
    let finish: () => void = () => {};
    vi.mocked(sendMessage).mockImplementation((_id, _text, handlers) => {
      emitToken = (delta) => handlers.onToken?.(delta);
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    });

    const { container } = render(<ChatView />);
    sendText("去北京玩 3 天");

    expect(await screen.findByText("思考中")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "打断" })).toBeInTheDocument();

    act(() => emitToken("为您规划故宫一日游"));
    expect(screen.queryByText("思考中")).not.toBeInTheDocument();
    expect(messageList(container)).toHaveTextContent("为您规划故宫一日游");

    await act(async () => finish());
    await waitFor(() => expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument());
  });

  it("打断后保留已生成部分正文，状态复位且可再次发送", async () => {
    mockStreamUntilAbort(["为您规划", "故宫一日游"]);

    const { container } = render(<ChatView />);
    sendText("去北京玩 3 天");

    fireEvent.click(await screen.findByRole("button", { name: "打断" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument());
    const text = messageList(container).textContent ?? "";
    expect(text).toContain("去北京玩 3 天");
    expect(text).toContain("为您规划故宫一日游");
    expect(text).not.toMatch(ERROR_HINTS);
    expect(screen.getByRole("textbox", { name: "旅行需求" })).toBeEnabled();

    // 打断后可以再次发送，不与上一轮残留混淆。
    vi.mocked(sendMessage).mockResolvedValueOnce(undefined);
    sendText("换一家更便宜的酒店");
    await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(2));
  });

  it("尚无正文时打断，不追加空的助手消息，且不展示错误", async () => {
    mockStreamUntilAbort([]);

    const { container } = render(<ChatView />);
    sendText("去北京玩 3 天");

    fireEvent.click(await screen.findByRole("button", { name: "打断" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "发送" })).toBeInTheDocument());
    expect(messageList(container).textContent).toBe("去北京玩 3 天");
    expect(container.textContent).not.toMatch(ERROR_HINTS);
  });
});

describe("ChatView（US3：删除行程后的残留清理）", () => {
  const summary: ConversationSummary = {
    id: "c1",
    itineraryId: "itin-1",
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

  it("clearItinerary 仅清除匹配的行程卡片，不误删其它行程", async () => {
    const ref = createRef<ChatViewHandle>();
    vi.mocked(getConversationMessages).mockResolvedValue([]);
    vi.mocked(getItinerary).mockResolvedValue(itinerary);
    render(<ChatView ref={ref} />);

    await act(async () => {
      ref.current?.openConversation(summary);
    });
    expect(await screen.findByText(/行程 · 北京/)).toBeInTheDocument();

    act(() => ref.current?.clearItinerary("other-itinerary"));
    expect(screen.getByText(/行程 · 北京/)).toBeInTheDocument();

    act(() => ref.current?.clearItinerary("itin-1"));
    await waitFor(() => expect(screen.queryByText(/行程 · 北京/)).not.toBeInTheDocument());
  });
});

describe("ChatView（US3：首次离开触发生成标题）", () => {
  const summary: ConversationSummary = {
    id: "c-title",
    itineraryId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    title: null,
    titleSource: null,
    titleStatus: "pending",
  };

  it("有消息当前会话离开时发出 POST 标题命令，且不等待模型", async () => {
    const ref = createRef<ChatViewHandle>();
    vi.mocked(listConversations).mockResolvedValue([summary]);
    vi.mocked(getConversationMessages).mockResolvedValue([
      { role: "user", text: "想去北京", ts: "2026-12-01T00:00:00.000Z" },
    ]);
    vi.mocked(getItinerary).mockResolvedValue(null);
    vi.mocked(requestConversationTitle).mockResolvedValue({
      ...summary,
      titleStatus: "generating",
    });

    render(<ChatView ref={ref} />);
    await act(async () => {
      ref.current?.openConversation(summary);
    });
    expect(await screen.findByText("想去北京")).toBeInTheDocument();

    await act(async () => {
      await ref.current?.leaveConversation({ keepalive: true });
    });

    expect(requestConversationTitle).toHaveBeenCalledWith("c-title", { keepalive: true });
  });

  it("已 ready/人工标题的会话再次离开不重复请求", async () => {
    const ref = createRef<ChatViewHandle>();
    vi.mocked(listConversations).mockResolvedValue([
      {
        ...summary,
        title: "人工标题",
        titleSource: "manual",
        titleStatus: "ready",
      },
    ]);
    vi.mocked(getConversationMessages).mockResolvedValue([
      { role: "user", text: "想去北京", ts: "2026-12-01T00:00:00.000Z" },
    ]);
    vi.mocked(getItinerary).mockResolvedValue(null);

    render(<ChatView ref={ref} />);
    await act(async () => {
      ref.current?.openConversation({
        ...summary,
        title: "人工标题",
        titleSource: "manual",
        titleStatus: "ready",
      });
    });
    expect(await screen.findByText("想去北京")).toBeInTheDocument();

    await act(async () => {
      await ref.current?.leaveConversation();
    });

    expect(requestConversationTitle).not.toHaveBeenCalled();
  });
});
