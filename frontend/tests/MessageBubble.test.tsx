import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MessageBubble from "../src/components/MessageBubble";

describe("MessageBubble", () => {
  it("tags the user role for styling", () => {
    render(<MessageBubble message={{ id: "1", role: "user", content: "去东京", created_at: "" }} />);
    expect(document.querySelector('[data-role="user"]')).toBeTruthy();
    expect(screen.getByText("去东京")).toBeTruthy();
  });

  it("tags the assistant role for styling", () => {
    render(<MessageBubble message={{ id: "2", role: "assistant", content: "哪里出发？", created_at: "" }} />);
    expect(document.querySelector('[data-role="assistant"]')).toBeTruthy();
    expect(screen.getByText("哪里出发？")).toBeTruthy();
  });

  it("tags the system role for styling", () => {
    render(<MessageBubble message={{ id: "3", role: "system", content: "已生成行程", created_at: "" }} />);
    expect(document.querySelector('[data-role="system"]')).toBeTruthy();
  });

  it("renders content as plain text without HTML", () => {
    render(<MessageBubble message={{ id: "4", role: "assistant", content: "<b>加粗</b>", created_at: "" }} />);
    expect(screen.getByText("<b>加粗</b>")).toBeTruthy();
    expect(document.querySelector("b")).toBeNull();
  });
});