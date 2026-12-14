import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createEncryptedStore } from "../../src/storage/index.js";
import { TEST_KEY, makeItinerary, makeTempDir } from "../helpers.js";

describe("encrypted store（加密落盘 + 最小非敏感索引）", () => {
  it("save/load/list/remove 闭环，磁盘为密文且索引不含隐私", async () => {
    const dir = await makeTempDir();
    const store = createEncryptedStore({ dataDir: dir, keyBase64: TEST_KEY });
    const itinerary = makeItinerary();

    await store.save(itinerary);

    const files = await readdir(dir);
    const encFile = files.find((f) => f.endsWith(".enc"));
    expect(encFile).toBeDefined();

    const ciphertext = await readFile(path.join(dir, encFile as string), "utf8");
    expect(ciphertext).not.toContain("北京");
    expect(ciphertext).not.toContain("东城区");

    const index = JSON.parse(await readFile(path.join(dir, "index.json"), "utf8")) as Record<
      string,
      unknown
    >[];
    expect(index).toHaveLength(1);
    expect(index[0]).toEqual({
      id: itinerary.id,
      ownerId: itinerary.userId,
      status: "draft",
      createdAt: itinerary.createdAt,
      updatedAt: itinerary.updatedAt,
      days: itinerary.days,
    });
    // 索引不得含目的地/位置等隐私字段。
    const indexText = JSON.stringify(index);
    expect(indexText).not.toContain("北京");
    expect(indexText).not.toContain("location");
    expect(indexText).not.toContain("destination");

    await expect(store.load(itinerary.id)).resolves.toEqual(itinerary);
    await expect(store.list()).resolves.toEqual([
      {
        id: itinerary.id,
        ownerId: itinerary.userId,
        status: "draft",
        createdAt: itinerary.createdAt,
        updatedAt: itinerary.updatedAt,
        days: itinerary.days,
      },
    ]);

    await expect(store.remove(itinerary.id)).resolves.toBe(true);
    await expect(store.load(itinerary.id)).resolves.toBeNull();
  });

  it("读取不存在的行程返回 null", async () => {
    const store = createEncryptedStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });
    await expect(store.load("missing")).resolves.toBeNull();
  });
});
