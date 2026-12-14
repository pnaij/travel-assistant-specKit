import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteItinerary, listItineraries } from "../services/api";
import type { ItinerarySummary } from "../types";
import ItinerariesView from "./ItinerariesView";

vi.mock("../services/api", () => ({
  listItineraries: vi.fn(),
  deleteItinerary: vi.fn(),
}));

const summary: ItinerarySummary = {
  id: "aaa",
  status: "draft",
  createdAt: "2026-12-03T00:00:00.000Z",
  updatedAt: "2026-12-03T00:00:00.000Z",
  days: 2,
};

/** 旧数据可能没有 `days`（data-model.md § ItinerarySummary.days），列表须降级展示。 */
const legacySummary: ItinerarySummary = {
  id: "bbb",
  status: "confirmed",
  createdAt: "2026-11-20T00:00:00.000Z",
  updatedAt: "2026-11-20T00:00:00.000Z",
};

function updatedOn(iso: string): string {
  return new Date(iso).toLocaleDateString("zh-CN");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ItinerariesView（我的行程列表）", () => {
  it("空列表显示暂无行程", async () => {
    vi.mocked(listItineraries).mockResolvedValue([]);
    render(<ItinerariesView onOpen={vi.fn()} />);
    expect(await screen.findByText("暂无行程")).toBeInTheDocument();
  });

  it("卡片展示「N 天行程 · 更新于日期」，不含目的地明文", async () => {
    // 即便后端误带 destination，列表也不得渲染（宪法 IV / 合约约束）。
    const withDestination = { ...summary, destination: "北京" } as ItinerarySummary;
    vi.mocked(listItineraries).mockResolvedValue([withDestination]);
    render(<ItinerariesView onOpen={vi.fn()} />);

    expect(await screen.findByText("2 天行程")).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`更新于 ${updatedOn(summary.updatedAt)}`)),
    ).toBeInTheDocument();
    expect(screen.getByText(/草稿/)).toBeInTheDocument();

    expect(screen.queryByText(/北京/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("北京");
  });

  it("缺少 days 时降级为「行程」，不留空、不显示天数", async () => {
    vi.mocked(listItineraries).mockResolvedValue([legacySummary]);
    render(<ItinerariesView onOpen={vi.fn()} />);

    expect(await screen.findByText("行程")).toBeInTheDocument();
    expect(screen.queryByText(/天行程/)).not.toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`更新于 ${updatedOn(legacySummary.updatedAt)}`)),
    ).toBeInTheDocument();
  });

  it("加载失败显示明确提示，且不误报空态", async () => {
    vi.mocked(listItineraries).mockRejectedValue(new Error("请求失败（HTTP 500）"));
    render(<ItinerariesView onOpen={vi.fn()} />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("加载行程失败：请求失败（HTTP 500）");
    expect(screen.queryByText("暂无行程")).not.toBeInTheDocument();
  });

  it("点击行程条目回调 onOpen(id)", async () => {
    const onOpen = vi.fn();
    vi.mocked(listItineraries).mockResolvedValue([summary]);
    render(<ItinerariesView onOpen={onOpen} />);
    fireEvent.click(await screen.findByRole("button", { name: /2 天行程/ }));
    expect(onOpen).toHaveBeenCalledWith("aaa");
  });

  it("删除需二次确认，确认后调用 deleteItinerary、移除条目并通知 onDeleted", async () => {
    const onDeleted = vi.fn();
    vi.mocked(listItineraries).mockResolvedValue([summary]);
    vi.mocked(deleteItinerary).mockResolvedValue(undefined);
    render(<ItinerariesView onOpen={vi.fn()} onDeleted={onDeleted} />);

    fireEvent.click(await screen.findByRole("button", { name: "删除" }));
    expect(deleteItinerary).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认删除" }));

    await waitFor(() => expect(deleteItinerary).toHaveBeenCalledWith("aaa"));
    expect(await screen.findByText("暂无行程")).toBeInTheDocument();
    expect(onDeleted).toHaveBeenCalledWith("aaa");
  });
});
