import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ConversationSummary } from "../types";
import SessionList from "./SessionList";

const conversations: ConversationSummary[] = [
  {
    id: "c1",
    itineraryId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "c2",
    itineraryId: "i1",
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
  },
];

describe("SessionList（US2：本人会话列表）", () => {
  it("渲染新建按钮与全部会话项", () => {
    render(
      <SessionList
        conversations={conversations}
        activeId={null}
        onNew={vi.fn()}
        onOpen={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "新建会话" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /继续会话/ })).toHaveLength(2);
  });

  it("点击会话项调用 onOpen，点击新建调用 onNew", () => {
    const onNew = vi.fn();
    const onOpen = vi.fn();
    render(
      <SessionList conversations={conversations} activeId={null} onNew={onNew} onOpen={onOpen} />,
    );

    fireEvent.click(screen.getAllByRole("button", { name: /继续会话/ })[0] as HTMLElement);
    expect(onOpen).toHaveBeenCalledWith(conversations[0]);

    fireEvent.click(screen.getByRole("button", { name: "新建会话" }));
    expect(onNew).toHaveBeenCalled();
  });
});
