import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import MessageBody from "./MessageBody";

describe("MessageBody（Markdown 渲染）", () => {
  it("**bold** 渲染为 <strong>，无字面星号", () => {
    const { container } = render(<MessageBody text={"**假设**：你没有提供预算，**已估算**成本为 CNY 1500。"} />);
    const strongs = container.querySelectorAll("strong");
    expect(strongs.length).toBeGreaterThanOrEqual(2);
    expect(strongs[0]?.textContent).toBe("假设");
    expect(strongs[1]?.textContent).toBe("已估算");
    expect(container.textContent).not.toContain("**");
    expect(container.textContent).toContain("1500");
  });

  it("- 列表渲染为 <ul><li>", () => {
    const { container } = render(<MessageBody text={"- 第一天：故宫\n- 第二天：长城"} />);
    expect(container.querySelectorAll("ul").length).toBeGreaterThan(0);
    const items = Array.from(container.querySelectorAll("li")).map((li) => li.textContent);
    expect(items).toEqual(expect.arrayContaining(["第一天：故宫", "第二天：长城"]));
  });

  it("`code` 渲染为 <code>", () => {
    const { container } = render(<MessageBody text="设置 `intercityTransport` 为 null" />);
    expect(container.querySelector("code")?.textContent).toBe("intercityTransport");
  });

  it("H2 标题与 ## 列表渲染且不可见源 ##/** 标记", () => {
    const { container } = render(<MessageBody text={"## 第三天\n\n**安排**：\n- 上午 栈桥"} />);
    expect(container.textContent).not.toContain("##");
    expect(container.textContent).not.toContain("**");
    expect(container.querySelector("h2")).toBeTruthy();
  });

  it("原始 HTML 标签被过滤（不跑 rehype-raw）", () => {
    const { container } = render(<MessageBody text={'evil<script>alert(1)</script>'} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("evil");
  });

  it("纯文本仍原样呈现", () => {
    const { container } = render(<MessageBody text={"你好，\n普通文本消息"} />);
    expect(screen.getByText(/你好/)).toBeInTheDocument();
    expect(container.textContent).toContain("普通文本消息");
  });
});
