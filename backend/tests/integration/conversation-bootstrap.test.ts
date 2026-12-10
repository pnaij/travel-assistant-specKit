import type { TranscriptContext } from "@earendil-works/pi-ai";
import { fauxAssistantMessage } from "@earendil-works/pi-ai/providers/faux";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildAuthedWorld } from "./auth-world.js";

function systemTexts(ctx: TranscriptContext): string {
  return ctx.messages
    .filter((m) => m.role === "system")
    .map((m) => (typeof m.content === "string" ? m.content : ""))
    .join("\n");
}

describe("POST /conversations（结构化首参 → 注入 Agent 上下文）", () => {
  it("destination/days/budget 作为 system 上下文出现在模型可见的首轮请求", async () => {
    const world = await buildAuthedWorld();
    const captured: TranscriptContext[] = [];
    world.faux.setResponses([
      (context: TranscriptContext) => {
        captured.push(context);
        return fauxAssistantMessage("好的", { stopReason: "stop" });
      },
    ]);

    // 用「奥斯陆 / 5 天 / 98765」这类不会出现在 SYSTEM_PROMPT 示例里的独特字段，
    // 证明注入的是「当前请求的结构化首参」而不是系统提示词示例文本的回放。
    const created = await request(world.app)
      .post("/api/conversations")
      .set("Authorization", `Bearer ${world.admin.token}`)
      .send({ destination: "奥斯陆", days: 5, budget: { amount: 98765 } })
      .expect(201);
    const conversationId = (created.body as { conversationId: string }).conversationId;

    await request(world.app)
      .post(`/api/conversations/${conversationId}/messages`)
      .set("Authorization", `Bearer ${world.admin.token}`)
      .send({ text: "按原计划谢谢" })
      .expect(200);

    expect(captured.length).toBeGreaterThan(0);
    const sys = systemTexts(captured[0] as TranscriptContext);
    expect(sys).toContain("奥斯陆");
    expect(sys).toMatch(/"days"\s*:\s*5|天数[^\n]*5/);
    expect(sys).toMatch(/"amount"\s*:\s*98765|98765/);
  });

  it("body 缺省时不报错、仍可创建会话", async () => {
    const world = await buildAuthedWorld();
    await request(world.app)
      .post("/api/conversations")
      .set("Authorization", `Bearer ${world.admin.token}`)
      .send({})
      .expect(201);
  });
});
