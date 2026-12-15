import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ConversationSummary } from "../../types";
import SessionList from "./SessionList";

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
    itineraryId: "i1",
    createdAt: "2026-12-02T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    title: null,
    titleSource: null,
    titleStatus: "pending",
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

  it("标题、生成中、失败重试与人工重命名入口", async () => {
    const onRetryTitle = vi.fn();
    const onRename = vi.fn();
    const titled: ConversationSummary[] = [
      {
        id: "auto",
        itineraryId: null,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
        title: "北京三日游",
        titleSource: "auto",
        titleStatus: "ready",
      },
      {
        id: "generating",
        itineraryId: null,
        createdAt: "2026-12-02T00:00:00.000Z",
        updatedAt: "2026-12-02T00:00:00.000Z",
        title: null,
        titleSource: null,
        titleStatus: "generating",
      },
      {
        id: "failed",
        itineraryId: null,
        createdAt: "2026-12-03T00:00:00.000Z",
        updatedAt: "2026-12-03T00:00:00.000Z",
        title: null,
        titleSource: null,
        titleStatus: "failed",
      },
    ];

    render(
      <SessionList
        conversations={titled}
        activeId={null}
        onNew={vi.fn()}
        onOpen={vi.fn()}
        onRetryTitle={onRetryTitle}
        onRename={onRename}
      />,
    );

    expect(screen.getByRole("button", { name: "继续会话 北京三日游" })).toBeInTheDocument();
    expect(screen.getByText("正在生成标题…")).toBeInTheDocument();
    expect(screen.getByText("标题待生成")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "重试生成标题" }));
    expect(onRetryTitle).toHaveBeenCalledWith(titled[2]);

    fireEvent.click(screen.getByRole("button", { name: "编辑会话标题 北京三日游" }));
    expect(screen.getByLabelText("编辑会话标题")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("编辑会话标题"), {
      target: { value: "人工标题" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onRename).toHaveBeenCalledWith(titled[0], "人工标题"));
  });
});
