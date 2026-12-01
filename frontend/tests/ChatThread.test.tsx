import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ChatThread from "../src/components/ChatThread";

describe("ChatThread", () => {
  it("renders message contents", () => {
    render(
      <ChatThread
        messages={[{ id: "1", role: "assistant", content: "你好，想去哪里？", created_at: "" }]}
      />,
    );

    expect(screen.getByText("你好，想去哪里？")).toBeTruthy();
  });
});