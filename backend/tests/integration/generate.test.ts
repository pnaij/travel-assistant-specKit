import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { describe, expect, it } from "vitest";
import { runTurn } from "../../src/services/itinerary/itinerary.service.js";
import type { TurnEvent } from "../../src/services/itinerary/itinerary.service.js";
import { buildWorld } from "./world.js";

const ITEMS = [
  { day: 1, type: "attraction", name: "故宫", timeSlot: "上午", location: "北京东城区", cost: 60 },
  {
    day: 1,
    type: "hotel",
    name: "示例酒店",
    timeSlot: "第 1 晚",
    location: "北京朝阳区",
    cost: 400,
  },
  {
    day: 1,
    type: "dining",
    name: "老北京炸酱面",
    timeSlot: "中午",
    location: "北京东城区",
    cost: 45,
  },
  { day: 1, type: "transport", name: "地铁", timeSlot: "全天", location: "北京", cost: 30 },
];

function itineraryText(): string {
  const json = JSON.stringify({
    destination: "北京",
    days: 3,
    budget: { amount: 3000, currency: "CNY", scope: "local" },
    intercityTransport: { mode: "高铁", costEstimate: 1100 },
    items: ITEMS,
  });
  return `以下是为您规划的行程：\n\`\`\`itinerary\n${json}\n\`\`\``;
}

describe("集成（US1）：文字需求 → 完整行程", () => {
  it("生成四类行程并加密落盘，发出 token/itinerary/done 事件", async () => {
    const { faux, store, makeAgent } = await buildWorld();
    faux.setResponses([
      fauxAssistantMessage(
        [fauxToolCall("search_attractions", { city: "北京", keyword: "故宫" })],
        {
          stopReason: "toolUse",
        },
      ),
      fauxAssistantMessage(itineraryText(), { stopReason: "stop" }),
    ]);
    const agent = makeAgent();

    const events: TurnEvent[] = [];
    const result = await runTurn({
      agent,
      store,
      userText: "去北京玩 3 天，预算 3000 元",
      userId: "99999999-9999-4999-8999-999999999999",
      emit: (event) => events.push(event),
    });

    expect(result.itinerary).not.toBeNull();
    expect(result.itinerary!.days).toBe(3);

    const types = [...new Set(result.itinerary!.items.map((item) => item.type))].sort();
    expect(types).toEqual(["attraction", "dining", "hotel", "transport"]);

    // 跨城大交通单列，不计入 items。
    expect(result.itinerary!.intercityTransport).toMatchObject({ mode: "高铁" });
    expect(result.itinerary!.items.some((item) => item.type === "hotel")).toBe(true);

    expect(events.some((event) => event.type === "token")).toBe(true);
    const tokenText = events
      .filter((event): event is Extract<TurnEvent, { type: "token" }> => event.type === "token")
      .map((event) => event.delta)
      .join("");
    // 协议围栏块不得泄漏到用户可见文本（bug frontend-bug-1）。
    expect(tokenText).toContain("以下是为您规划的行程");
    expect(tokenText).not.toContain("```itinerary");
    expect(tokenText).not.toContain('"destination"');
    const itineraryEvent = events.find((event) => event.type === "itinerary");
    expect(itineraryEvent?.type).toBe("itinerary");
    expect(events[events.length - 1]).toMatchObject({
      type: "done",
      itineraryId: result.itinerary!.id,
    });

    expect(await store.list()).toHaveLength(1);
    await expect(store.load(result.itinerary!.id)).resolves.toMatchObject({
      destination: "北京",
      days: 3,
    });
  });
});
