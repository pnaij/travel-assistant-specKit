import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Composer from "../src/components/Composer";

describe("Composer", () => {
  it("submits on Enter", () => {
    const onSend = vi.fn();
    render(<Composer draft="去东京" onDraftChange={() => {}} onSend={onSend} />);
    fireEvent.keyDown(screen.getByLabelText("消息输入"), { key: "Enter", shiftKey: false });
    expect(onSend).toHaveBeenCalled();
  });

  it("does not submit on Shift+Enter", () => {
    const onSend = vi.fn();
    render(<Composer draft="去东京" onDraftChange={() => {}} onSend={onSend} />);
    fireEvent.keyDown(screen.getByLabelText("消息输入"), { key: "Enter", shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("disables send when the draft is empty", () => {
    render(<Composer draft="" onDraftChange={() => {}} onSend={() => {}} />);
    expect((screen.getByText("发送") as HTMLButtonElement).disabled).toBe(true);
  });

  it("disables send when the disabled prop is set", () => {
    render(<Composer draft="去东京" onDraftChange={() => {}} onSend={() => {}} disabled />);
    expect((screen.getByText("发送") as HTMLButtonElement).disabled).toBe(true);
  });
});