import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ItineraryView from "./ItineraryView";
import type { Itinerary } from "../types";

const itinerary: Itinerary = {
  id: "test-id",
  destination: "北京",
  days: 2,
  budget: { amount: 3000, currency: "CNY", scope: "local" },
  intercityTransport: { mode: "高铁", costEstimate: 1100 },
  status: "draft",
  items: [
    { id: "1", day: 1, type: "attraction", name: "故宫", timeSlot: "上午", location: "东城区", cost: 60, status: "proposed" },
    { id: "2", day: 1, type: "hotel", name: "示例酒店", timeSlot: "第 1 晚", location: "朝阳区", cost: 400, status: "proposed" },
    { id: "3", day: 1, type: "dining", name: "老北京炸酱面", timeSlot: "中午", location: "东城区", cost: 45, status: "proposed" },
    { id: "4", day: 1, type: "transport", name: "地铁", timeSlot: "全天", location: "北京", cost: 30, status: "proposed" },
  ],
  createdAt: "2026-12-03T10:00:00.000Z",
  updatedAt: "2026-12-03T10:00:00.000Z",
};

describe("ItineraryView", () => {
  it("按天渲染四类行程项与预算信息", () => {
    render(<ItineraryView itinerary={itinerary} />);
    expect(screen.getByText(/北京（2 天）/)).toBeInTheDocument();
    expect(screen.getByText("故宫")).toBeInTheDocument();
    expect(screen.getByText("🏛️ 景点")).toBeInTheDocument();
    expect(screen.getByText("🏨 酒店")).toBeInTheDocument();
    expect(screen.getByText("🚇 交通")).toBeInTheDocument();
    expect(screen.getByText("🍜 餐饮")).toBeInTheDocument();
    expect(screen.getByText(/跨城大交通/)).toBeInTheDocument();
  });

  it("不含用户输入框/调整按钮（既有 frontend-bug-2 守护）", () => {
    const { container } = render(<ItineraryView itinerary={itinerary} />);
    expect(container.querySelectorAll("input")).toHaveLength(0);
    expect(screen.queryByLabelText("行程反馈")).toBeNull();
    expect(screen.queryByRole("button", { name: "调整" })).toBeNull();
  });
});
