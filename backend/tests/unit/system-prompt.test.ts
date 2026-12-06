import { describe, expect, it } from "vitest";
import { SYSTEM_PROMPT } from "../../src/agent/system-prompt.js";

describe("system-prompt（backend-bug-1 决策契约）", () => {
  it("给出显式的草稿导向与最佳信息增益追问（不是固定 4 问）", () => {
    expect(SYSTEM_PROMPT).toContain("草稿");
    expect(SYSTEM_PROMPT).toMatch(/最具信息增益|最有信息增益/);
    expect(SYSTEM_PROMPT).toMatch(/不可解|不能合理补足|无法合理补足/);
    // 不应再要求「等所有问题都补全后才允许输出 itinerary」。
    expect(SYSTEM_PROMPT).not.toMatch(/必须先提问澄清|必须等.*(完|补全)/);
  });
});
