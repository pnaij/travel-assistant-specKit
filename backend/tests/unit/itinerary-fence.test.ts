import { describe, expect, it } from "vitest";
import {
  createFenceFilter,
  stripItineraryFence,
} from "../../src/services/itinerary/itinerary.service.js";

describe("stripItineraryFence", () => {
  it("剥掉 ```itinerary 围栏块，保留围栏外文本", () => {
    const text = '以下是为您规划的行程：\n```itinerary\n{"destination":"北京"}\n```';
    const cleaned = stripItineraryFence(text);
    expect(cleaned).toContain("以下是为您规划的行程");
    expect(cleaned).not.toContain("```itinerary");
    expect(cleaned).not.toContain('"destination"');
  });

  it("无围栏文本原样保留", () => {
    const text = "你好，请提供目的地和预算。";
    expect(stripItineraryFence(text)).toBe(text);
  });
});

describe("createFenceFilter（流式围栏过滤）", () => {
  function feed(chunks: string[]): string {
    const filter = createFenceFilter();
    let out = "";
    for (const chunk of chunks) out += filter.write(chunk);
    out += filter.flush();
    return out;
  }

  it("跨 chunk 边界剔除围栏块", () => {
    const text = '以下是为您规划：\n```itinerary\n{"days":3}\n```';
    const chunks: string[] = [];
    for (let i = 0; i < text.length; i += 3) chunks.push(text.slice(i, i + 3));
    const out = feed(chunks);
    expect(out).toContain("以下是为您规划：");
    expect(out).not.toContain("```itinerary");
    expect(out).not.toContain('"days"');
  });

  it("围栏 opener 被切成两块的边界情形", () => {
    const out = feed(["以下为", "：\n```iti", 'nerary\n{"x":1}\n', "```"]);
    expect(out).toContain("以下为：");
    expect(out).not.toContain("```iti");
    expect(out).not.toContain('"x"');
  });

  it("无围栏时 flush 留住尾部", () => {
    expect(feed(["你好", "世界"])).toBe("你好世界");
  });
});