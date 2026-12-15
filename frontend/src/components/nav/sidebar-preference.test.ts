import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readSidebarCollapsed, writeSidebarCollapsed } from "./sidebar-preference";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("侧边栏偏好（按用户作用域）", () => {
  it("默认展开，非法值按展开处理", () => {
    expect(readSidebarCollapsed("u1")).toBe(false);
    localStorage.setItem("travel-assistant-sidebar-collapsed:u1", "not-true");
    expect(readSidebarCollapsed("u1")).toBe(false);
  });

  it("写入 true/false 后读取保持，且不同用户相互隔离", () => {
    writeSidebarCollapsed("u1", true);
    writeSidebarCollapsed("u2", false);
    expect(readSidebarCollapsed("u1")).toBe(true);
    expect(readSidebarCollapsed("u2")).toBe(false);
  });

  it("storage 抛错时读取默认展开、写入不抛出", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    expect(readSidebarCollapsed("u1")).toBe(false);

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    expect(() => writeSidebarCollapsed("u1", true)).not.toThrow();
  });
});
