import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ChatThread from "../src/components/ChatThread";

const scrollIntoView = vi.fn();

beforeEach(() => {
  scrollIntoView.mockClear();
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    value: scrollIntoView,
    writable: true,
    configurable: true,
  });
});

describe("ChatThread", () => {
  it("shows the empty state when there are no messages", () => {
    render(<ChatThread messages={[]} />);
    expect(screen.getByText(/开始规划你的旅程/)).toBeTruthy();
  });

  it("renders messages and scrolls to the bottom", () => {
    render(<ChatThread messages={[{ id: "1", role: "assistant", content: "你好", created_at: "" }]} />);
    expect(screen.getByText("你好")).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("shows the thinking placeholder while loading", () => {
    render(<ChatThread messages={[]} isLoading />);
    expect(screen.getByText(/思考中/)).toBeTruthy();
  });
});