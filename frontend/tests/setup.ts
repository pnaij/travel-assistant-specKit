import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// jsdom does not implement scrollIntoView; stub it so components that auto-scroll
// can run in tests without a per-file shim.
Object.defineProperty(Element.prototype, "scrollIntoView", {
  value: vi.fn(),
  writable: true,
  configurable: true,
});

afterEach(() => {
  cleanup();
});