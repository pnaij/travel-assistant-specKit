import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "./theme-provider";
import ThemeToggle from "./theme-toggle";

function renderToggle() {
  return render(
    <ThemeProvider defaultTheme="light">
      <ThemeToggle />
    </ThemeProvider>,
  );
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
});

describe("ThemeToggle（FR-011 / SC-007）", () => {
  it("默认浅色：<html> 不含 .dark，按钮可访问名为「明暗切换」", () => {
    renderToggle();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(screen.getByRole("button", { name: "明暗切换" })).toBeInTheDocument();
  });

  it("点击后切换为深色：<html> 含 .dark，并持久化到 localStorage", () => {
    renderToggle();
    fireEvent.click(screen.getByRole("button", { name: "明暗切换" }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("travel-assistant-theme")).toBe("dark");
  });

  it("再次点击切回浅色", () => {
    renderToggle();
    const button = screen.getByRole("button", { name: "明暗切换" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(window.localStorage.getItem("travel-assistant-theme")).toBe("light");
  });
});
