import { fauxAssistantMessage } from "@earendil-works/pi-ai/providers/faux";
import { describe, expect, it } from "vitest";
import { runTurn } from "../../src/services/itinerary/itinerary.service.js";
import type { TurnEvent } from "../../src/services/itinerary/itinerary.service.js";
import { makeItinerary } from "../helpers.js";
import { buildWorld } from "./world.js";

function updatedText(hotelName: string): string {
  const items = [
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
      name: hotelName,
      timeSlot: "第 1 晚",
      location: "北京地铁国贸站附近",
      cost: 320,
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
  const json = JSON.stringify({
    destination: "北京",
    days: 2,
    budget: { amount: 3000, currency: "CNY", scope: "local" },
    intercityTransport: null,
    items,
  });
  return `已按要求更新：\n\`\`\`itinerary\n${json}\n\`\`\``;
}

describe("集成（US2）：反馈 → 更新后的行程", () => {
  it("复用同一行程 id，仅更新受影响项并继续持久化", async () => {
    const { faux, store, makeAgent } = await buildWorld();
    const initial = makeItinerary();
    await store.save(initial);

    faux.setResponses([
      fauxAssistantMessage(updatedText("更便宜地铁酒店"), { stopReason: "stop" }),
    ]);
    // 跨会话续用：新会话解密载入历史行程作为上下文。
    const agent = makeAgent(initial);

    const events: TurnEvent[] = [];
    const result = await runTurn({
      agent,
      store,
      userText: "把第 1 晚的酒店换成更便宜、离地铁近的",
      userId: initial.userId,
      existingItinerary: initial,
      emit: (event) => events.push(event),
    });

    expect(result.itinerary).not.toBeNull();
    expect(result.itinerary!.id).toBe(initial.id);
    expect(result.itinerary!.createdAt).toBe(initial.createdAt);

    const hotel = result.itinerary!.items.find((item) => item.type === "hotel");
    expect(hotel?.name).toBe("更便宜地铁酒店");
    // 未受影响的景点保持原有 id。
    const attraction = result.itinerary!.items.find((item) => item.type === "attraction");
    expect(attraction?.id).toBe(initial.items.find((item) => item.type === "attraction")?.id);

    expect(events[events.length - 1]).toMatchObject({ type: "done", itineraryId: initial.id });
    expect(await store.list()).toHaveLength(1);

    const tokenText = events
      .filter((event): event is Extract<TurnEvent, { type: "token" }> => event.type === "token")
      .map((event) => event.delta)
      .join("");
    expect(tokenText).not.toContain("```itinerary");
    expect(tokenText).not.toContain('"hotel"');
  });
});
