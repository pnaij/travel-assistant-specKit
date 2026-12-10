import { fauxAssistantMessage } from "@earendil-works/pi-ai/providers/faux";
import { describe, expect, it } from "vitest";
import { runTurn } from "../../src/services/itinerary/itinerary.service.js";
import type { TurnEvent } from "../../src/services/itinerary/itinerary.service.js";
import { buildWorld } from "./world.js";

describe("集成（backend-bug-1）：LLM 自主决定草稿 vs. 澄清", () => {
  it("模型给出草稿 → 立即发出 itinerary，不要求用户补全问卷", async () => {
    const { faux, store, makeAgent } = await buildWorld();
    const draft = `我已为你生成一版草稿行程（已按常见消费估算），你可以直接在此基础上继续调整：\n\`\`\`itinerary\n${JSON.stringify(
      {
        destination: "北京",
        days: 2,
        budget: { amount: 2000, currency: "CNY", scope: "local" },
        intercityTransport: null,
        items: [
          {
            day: 1,
            type: "attraction",
            name: "故宫",
            timeSlot: "上午",
            location: "北京东城区",
            cost: 60,
          },
          {
            day: 1,
            type: "hotel",
            name: "国贸站桩酒店",
            timeSlot: "第 1 晚",
            location: "北京朝阳区",
            cost: 400,
          },
          {
            day: 1,
            type: "dining",
            name: "全聚德",
            timeSlot: "晚上",
            location: "北京东城区",
            cost: 200,
          },
          { day: 1, type: "transport", name: "地铁", timeSlot: "全天", location: "北京", cost: 30 },
        ],
      },
    )}\n\`\`\``;
    faux.setResponses([fauxAssistantMessage(draft, { stopReason: "stop" })]);

    const events: TurnEvent[] = [];
    // 只给「目的地 + 天数」，没有预算、没出发地、没偏好。
    const result = await runTurn({
      agent: makeAgent(),
      store,
      userText: "想去北京玩两天（其它你先帮我定）",
      userId: "99999999-9999-4999-8999-999999999999",
      emit: (event) => events.push(event),
    });

    expect(result.itinerary).not.toBeNull();
    expect(events.some((e) => e.type === "itinerary")).toBe(true);
    // 最后一帧仍是 done（携带 id），而不是要求用户补齐 4 个字段。
    expect(events[events.length - 1]).toMatchObject({ type: "done" });
    expect(
      events.filter((e): e is Extract<TurnEvent, { type: "done" }> => e.type === "done")[0]
        ?.itineraryId,
    ).toBe(result.itinerary!.id);
  });

  it("真不可解歧义 → 只挑一个追问，不硬塞围栏，也不构造成额外伪 itinerary", async () => {
    const { faux, store, makeAgent } = await buildWorld();
    faux.setResponses([
      fauxAssistantMessage("你说「去江浙沪」的城市比较多：想以哪个城市为中心开展行程？", {
        stopReason: "stop",
      }),
    ]);
    const events: TurnEvent[] = [];
    const result = await runTurn({
      agent: makeAgent(),
      store,
      userText: "想去江浙沪玩玩",
      userId: "99999999-9999-4999-8999-999999999999",
      emit: (event) => events.push(event),
    });

    expect(result.itinerary).toBeNull();
    expect(events.some((e) => e.type === "itinerary")).toBe(false);
    expect(events[events.length - 1]).toMatchObject({ type: "done", itineraryId: null });
  });
});
