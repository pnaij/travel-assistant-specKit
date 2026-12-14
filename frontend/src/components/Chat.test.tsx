import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import Chat from "./Chat";

function renderChat(overrides: Partial<ComponentProps<typeof Chat>> = {}) {
  const props: ComponentProps<typeof Chat> = {
    busy: false,
    onSend: vi.fn(),
    onInterrupt: vi.fn(),
    ...overrides,
  };
  render(<Chat {...props} />);
  return props;
}

describe("Chat（US2：思考中/打断）", () => {
  it("生成中：按钮显示「打断」，点击触发 onInterrupt 且输入框禁用", () => {
    const props = renderChat({ busy: true });

    const interrupt = screen.getByRole("button", { name: "打断" });
    expect(interrupt).toHaveAttribute("type", "button");
    expect(screen.getByRole("textbox", { name: "旅行需求" })).toBeDisabled();

    fireEvent.click(interrupt);
    expect(props.onInterrupt).toHaveBeenCalledTimes(1);
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it("空闲：按钮显示「发送」，空输入时禁用", () => {
    renderChat();

    const send = screen.getByRole("button", { name: "发送" });
    expect(send).toHaveAttribute("type", "submit");
    expect(send).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "旅行需求" })).toBeEnabled();
  });

  it("空闲：输入后提交调用 onSend 并清空输入", () => {
    const props = renderChat();
    const input = screen.getByRole("textbox", { name: "旅行需求" });

    fireEvent.change(input, { target: { value: "去北京玩 3 天" } });
    expect(screen.getByRole("button", { name: "发送" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "发送" }));

    expect(props.onSend).toHaveBeenCalledWith("去北京玩 3 天");
    expect(input).toHaveValue("");
  });
});
