import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteItinerary, getItinerary } from "../services/api";
import type { Itinerary } from "../types";
import ItineraryDetailView from "./ItineraryDetailView";

vi.mock("../services/api", () => ({
  getItinerary: vi.fn(),
  deleteItinerary: vi.fn(),
}));

const itinerary: Itinerary = {
  id: "test-id",
  destination: "北京",
  days: 2,
  budget: { amount: 3000, currency: "CNY", scope: "local" },
  intercityTransport: null,
  status: "draft",
  items: [
    {
      id: "1",
      day: 1,
      type: "attraction",
      name: "故宫",
      timeSlot: "上午",
      location: "东城区",
      cost: 60,
      status: "proposed",
    },
  ],
  createdAt: "2026-12-03T10:00:00.000Z",
  updatedAt: "2026-12-03T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ItineraryDetailView（行程详情）", () => {
  it("加载并渲染完整行程（目的地、按天分组、条目与预算）", async () => {
    vi.mocked(getItinerary).mockResolvedValue(itinerary);
    render(<ItineraryDetailView itineraryId="test-id" onBack={vi.fn()} />);

    // 目的地只在详情页（解密后）展示。
    expect(await screen.findByText(/行程 · 北京（2 天）/)).toBeInTheDocument();
    expect(getItinerary).toHaveBeenCalledWith("test-id");
    expect(screen.getByText("第 1 天")).toBeInTheDocument();
    expect(screen.getByText("故宫")).toBeInTheDocument();
    expect(screen.getByText("东城区")).toBeInTheDocument();
    expect(screen.getByText(/当地预算 CNY 3,000/)).toBeInTheDocument();
  });

  it("行程不存在时显示占位", async () => {
    vi.mocked(getItinerary).mockResolvedValue(null);
    render(<ItineraryDetailView itineraryId="missing" onBack={vi.fn()} />);
    expect(await screen.findByText("行程不存在。")).toBeInTheDocument();
  });

  it("点击返回按钮回调 onBack", async () => {
    const onBack = vi.fn();
    vi.mocked(getItinerary).mockResolvedValue(itinerary);
    render(<ItineraryDetailView itineraryId="test-id" onBack={onBack} />);
    fireEvent.click(await screen.findByRole("button", { name: "返回列表" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("删除需二次确认，确认后调用 deleteItinerary、通知 onDeleted 并返回列表", async () => {
    const onBack = vi.fn();
    const onDeleted = vi.fn();
    vi.mocked(getItinerary).mockResolvedValue(itinerary);
    vi.mocked(deleteItinerary).mockResolvedValue(undefined);
    render(<ItineraryDetailView itineraryId="test-id" onBack={onBack} onDeleted={onDeleted} />);

    fireEvent.click(await screen.findByRole("button", { name: "删除行程" }));
    expect(deleteItinerary).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /确认删除/ }));

    await waitFor(() => expect(deleteItinerary).toHaveBeenCalledWith("test-id"));
    expect(onDeleted).toHaveBeenCalledWith("test-id");
    expect(onBack).toHaveBeenCalled();
  });
});
