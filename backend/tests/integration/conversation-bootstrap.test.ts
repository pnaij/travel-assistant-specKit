import { describe, expect, it } from "vitest";
import request from "supertest";
import express from "express";
import { createModels } from "@earendil-works/pi-ai";
import type { TranscriptContext } from "@earendil-works/pi-ai";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import { createTravelAgent } from "../../src/agent/agent.js";
import { createTools } from "../../src/agent/tools/index.js";
import { createAmapClient } from "../../src/services/amap/amap.js";
import { createQWeatherClient } from "../../src/services/qweather/qweather.js";
import { createEncryptedStore } from "../../src/storage/index.js";
import { createItineraryService } from "../../src/services/itinerary/itinerary.service.js";
import { createRouter } from "../../src/api/routes.js";
import { errorHandler } from "../../src/api/errors.js";
import { createMockHttp, makeTempDir, TEST_KEY } from "../helpers.js";
import { amapFixture, qweatherFixture } from "./world.js";

async function buildApp() {
  const faux = fauxProvider();
  const models = createModels();
  models.setProvider(faux.provider);
  const model = faux.getModel();

  const amap = createAmapClient(createMockHttp(amapFixture), "amap-key");
  const qweather = createQWeatherClient(createMockHttp(qweatherFixture), "qweather-key", {
    apiHost: "https://abcxyz.qweatherapi.com",
  });
  const tools = createTools({ amap, qweather });
  const store = createEncryptedStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
  const itineraryService = createItineraryService(store);

  const makeAgent = (opts: unknown) =>
    createTravelAgent({ models, model, tools, ...(opts as object) });

  const app = express();
  app.use(express.json());
  app.use(
    "/api",
    createRouter({
      createAgent: makeAgent,
      itineraryService,
      store,
    }),
  );
  app.use(errorHandler);
  return { app, faux };
}

function systemTexts(ctx: TranscriptContext): string {
  return ctx.messages
    .filter((m) => m.role === "system")
    .map((m) => (typeof m.content === "string" ? m.content : ""))
    .join("\n");
}

describe("POST /conversations（结构化首参 → 注入 Agent 上下文）", () => {
  it("destination/days/budget 作为 system 上下文出现在模型可见的首轮请求", async () => {
    const { app, faux } = await buildApp();
    const captured: TranscriptContext[] = [];
    faux.setResponses([
      (context: TranscriptContext) => {
        captured.push(context);
        return fauxAssistantMessage("好的", { stopReason: "stop" });
      },
    ]);

    // 用「奥斯陆 / 5 天 / 98765」这类不会出现在 SYSTEM_PROMPT 示例里的独特字段，
    // 证明注入的是「当前请求的结构化首参」而不是系统提示词示例文本的回放。
    const created = await request(app)
      .post("/api/conversations")
      .send({ destination: "奥斯陆", days: 5, budget: { amount: 98765 } })
      .set("content-type", "application/json")
      .expect(201);
    const conversationId = (created.body as { conversationId: string }).conversationId;

    await request(app)
      .post(`/api/conversations/${conversationId}/messages`)
      .send({ text: "按原计划谢谢" })
      .set("content-type", "application/json")
      .expect(200);

    expect(captured.length).toBeGreaterThan(0);
    const sys = systemTexts(captured[0]!);
    expect(sys).toContain("奥斯陆");
    expect(sys).toMatch(/"days"\s*:\s*5|天数[^\n]*5/);
    expect(sys).toMatch(/"amount"\s*:\s*98765|98765/);
  });

  it("body 缺省时不报错、仍可创建会话", async () => {
    const { app } = await buildApp();
    await request(app).post("/api/conversations").send({}).expect(201);
  });
});
