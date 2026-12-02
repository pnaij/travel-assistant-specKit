import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ItineraryView from "../src/components/ItineraryView";
import type { Itinerary } from "../src/services/api";

const itinerary: Itinerary = {
  id: "i1",
  destination: "东京",
  start_date: "2026-12-10",
  end_date: "2026-12-14",
  travelers: 2,
  status: "draft",
  days: [
    {
      date: "2026-12-10",
      accommodation: "东京塔酒店",
      activities: [
        { name: "晚餐", type: "dining", start_time: "18:00", end_time: "20:00" },
        { name: "浅草寺", type: "attraction", start_time: "09:00", end_time: "11:00", notes: "求签" },
      ],
    },
  ],
};

describe("ItineraryView", () => {
  it("renders nothing when the itinerary is null", () => {
    const { container } = render(<ItineraryView itinerary={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("shows the destination header, days and accommodation", () => {
    render(<ItineraryView itinerary={itinerary} />);
    expect(screen.getByText("东京")).toBeTruthy();
    expect(screen.getByText(/2 人同行/)).toBeTruthy();
    expect(screen.getByText(/东京塔酒店/)).toBeTruthy();
  });

  it("sorts activities by start time and shows type, time and notes", () => {
    render(<ItineraryView itinerary={itinerary} />);
    const names = screen.getAllByTestId("activity").map((el) => el.textContent ?? "");
    expect(names[0]).toContain("浅草寺");
    expect(names[0]).toContain("09:00");
    expect(names[0]).toContain("求签");
    expect(names[1]).toContain("晚餐");
    expect(document.querySelector('[data-type="attraction"]')).toBeTruthy();
    expect(document.querySelector('[data-type="dining"]')).toBeTruthy();
  });
});