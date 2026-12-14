import type { Agent } from "@earendil-works/pi-agent-core";
import { describe, expect, it, vi } from "vitest";
import { runTurn } from "../../src/services/itinerary/itinerary.service.js";
import type { TurnEvent } from "../../src/services/itinerary/itinerary.service.js";
import type { EncryptedStore } from "../../src/storage/index.js";

type Listener = (event: unknown, signal?: AbortSignal) => Promise<void> | void;

/** 极简假 Agent：只模拟 runTurn 用到的 subscribe / prompt / state / signal。 */
function createFakeAgent(options: { signal?: AbortSignal; tokens?: string[] }): Agent {
  const listeners: Listener[] = [];
  const agent = {
    signal: options.signal,
    state: { errorMessage: undefined, messages: [] as unknown[] },
    subscribe(listener: Listener) {
      listeners.push(listener);
      return () => {};
    },
    async prompt() {
      for (const delta of options.tokens ?? []) {
        for (const listener of listeners) {
          await listener(
            { type: "message_update", assistantMessageEvent: { type: "text_delta", delta } },
            options.signal,
          );
        }
      }
    },
  };
  return agent as unknown as Agent;
}

function createFakeStore() {
  const save = vi.fn(async () => {});
  const store = {
    save,
    load: vi.fn(async () => null),
    list: vi.fn(async () => []),
    remove: vi.fn(async () => false),
  };
  return { store: store as unknown as EncryptedStore, save };
}

function summarize(events: TurnEvent[]): string[] {
  return events.map((event) => event.type);
}

describe("runTurn 中止（US2：打断）", () => {
  it("传入已中止的 signal：不发 done/error、不落盘、返回空行程", async () => {
    const controller = new AbortController();
    controller.abort();
    const agent = createFakeAgent({ signal: controller.signal, tokens: ["部分正文"] });
    const { store, save } = createFakeStore();
    const events: TurnEvent[] = [];

    const result = await runTurn({
      agent,
      store,
      userText: "去北京玩 3 天",
      userId: "99999999-9999-4999-8999-999999999999",
      signal: controller.signal,
      emit: (event) => events.push(event),
    });

    expect(result).toEqual({ itinerary: null });
    expect(summarize(events)).not.toContain("done");
    expect(summarize(events)).not.toContain("error");
    expect(save).not.toHaveBeenCalled();
  });

  it("agent 自身 signal 已中止时同样不发出收尾事件", async () => {
    const controller = new AbortController();
    controller.abort();
    const agent = createFakeAgent({ signal: controller.signal });
    const { store, save } = createFakeStore();
    const events: TurnEvent[] = [];

    const result = await runTurn({
      agent,
      store,
      userText: "去北京玩 3 天",
      userId: "99999999-9999-4999-8999-999999999999",
      emit: (event) => events.push(event),
    });

    expect(result).toEqual({ itinerary: null });
    expect(summarize(events)).not.toContain("done");
    expect(summarize(events)).not.toContain("error");
    expect(save).not.toHaveBeenCalled();
  });
});
