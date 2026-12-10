import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Itinerary } from "../src/domain/types.js";
import type { HttpClientLike } from "../src/services/http/client.js";

/** 固定 32 字节 base64 测试密钥。 */
export const TEST_KEY = Buffer.alloc(32, 0x5a).toString("base64");

/** 构建一个按 URL 路由的 mock HttpClient（适配器单元/集成测试用）。 */
export function createMockHttp(handler: (url: string) => unknown): HttpClientLike {
  return {
    async get(url) {
      return handler(url) as never;
    },
    async post(url) {
      return handler(url) as never;
    },
    async request(url) {
      return handler(url) as never;
    },
  };
}

export async function makeTempDir(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), "travel-assistant-test-"));
}

export function makeItinerary(overrides: Partial<Itinerary> = {}): Itinerary {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    userId: "99999999-9999-4999-8999-999999999999",
    destination: "北京",
    days: 2,
    budget: { amount: 3000, currency: "CNY", scope: "local" },
    intercityTransport: null,
    status: "draft",
    items: [
      {
        id: "a",
        day: 1,
        type: "attraction",
        name: "故宫",
        timeSlot: "上午",
        location: "北京东城区",
        cost: 60,
        status: "proposed",
      },
      {
        id: "b",
        day: 1,
        type: "hotel",
        name: "北京饭店",
        timeSlot: "第 1 晚",
        location: "北京东城区",
        cost: 600,
        status: "proposed",
      },
      {
        id: "c",
        day: 1,
        type: "dining",
        name: "全聚德",
        timeSlot: "晚上",
        location: "北京东城区",
        cost: 200,
        status: "proposed",
      },
      {
        id: "d",
        day: 1,
        type: "transport",
        name: "地铁",
        timeSlot: "全天",
        location: "北京",
        cost: 30,
        status: "proposed",
      },
    ],
    createdAt: "2026-12-03T00:00:00.000Z",
    updatedAt: "2026-12-03T00:00:00.000Z",
    ...overrides,
  };
}
