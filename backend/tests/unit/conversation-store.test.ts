import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Conversation, ConversationMessage } from "../../src/domain/types.js";
import { encrypt } from "../../src/services/crypto/cipher.js";
import { createConversationStore } from "../../src/storage/conversation.store.js";
import { TEST_KEY, makeTempDir } from "../helpers.js";

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function msg(role: "user" | "assistant", text: string, ts: string): ConversationMessage {
  return { role, text, ts };
}

interface LegacyRecord {
  id: string;
  userId: string;
  itineraryId: string | null;
  messages: ConversationMessage[];
  createdAt: string;
  updatedAt: string;
}

function conversationsDir(dataDir: string): string {
  return path.join(dataDir, "conversations");
}

/** 直接落一份「旧版」密文（无 title/titleSource/titleStatus）与明文索引。 */
async function seedLegacy(
  dataDir: string,
  records: LegacyRecord[],
  indexOrder: string[] = records.map((r) => r.id),
): Promise<Map<string, string>> {
  const dir = conversationsDir(dataDir);
  await mkdir(dir, { recursive: true });
  const files = new Map<string, string>();
  for (const record of records) {
    const file = path.join(dir, `${record.id}.enc`);
    await writeFile(file, encrypt(JSON.stringify(record), TEST_KEY), "utf8");
    files.set(record.id, file);
  }
  const byId = new Map(records.map((r) => [r.id, r]));
  const index = indexOrder.map((id) => {
    const record = byId.get(id) as LegacyRecord;
    return {
      id: record.id,
      userId: record.userId,
      itineraryId: record.itineraryId,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  });
  await writeFile(path.join(dir, "index.json"), JSON.stringify(index, null, 2), "utf8");
  return files;
}

describe("conversation store（加密标题字段 + 串行 update + owner 摘要）", () => {
  it("旧密文缺少标题字段仍可读，投影默认空/pending，且不回填", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
    const files = await seedLegacy(dir, [
      {
        id: "legacy-1",
        userId: USER_A,
        itineraryId: null,
        messages: [msg("user", "旧会话内容", "2026-01-01T00:00:00.000Z")],
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
    const file = files.get("legacy-1") as string;
    const before = await readFile(file, "utf8");

    const loaded = await store.get("legacy-1");
    expect(loaded).toMatchObject({
      id: "legacy-1",
      title: null,
      titleSource: null,
      titleStatus: "pending",
      messages: [{ role: "user", text: "旧会话内容" }],
    });

    const summaries = await store.listByUser(USER_A);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({
      id: "legacy-1",
      title: null,
      titleSource: null,
      titleStatus: "pending",
    });

    // 读取不得批量回填/改写旧密文。
    expect(await readFile(file, "utf8")).toBe(before);
  });

  it("create 默认 pending/null，标题只进密文，明文索引不含标题与消息", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
    const created = await store.create({
      userId: USER_A,
      itineraryId: null,
      messages: [msg("user", "秘密行程内容", "2026-01-01T00:00:00.000Z")],
    });

    expect(created).toMatchObject({ title: null, titleSource: null, titleStatus: "pending" });
    await expect(store.get(created.id)).resolves.toMatchObject({
      title: null,
      titleSource: null,
      titleStatus: "pending",
    });

    const indexRaw = await readFile(path.join(conversationsDir(dir), "index.json"), "utf8");
    const index = JSON.parse(indexRaw) as Record<string, unknown>[];
    expect(index).toHaveLength(1);
    expect(Object.keys(index[0] as Record<string, unknown>).sort()).toEqual([
      "createdAt",
      "id",
      "itineraryId",
      "updatedAt",
      "userId",
    ]);
    expect(indexRaw).not.toContain("title");
    expect(indexRaw).not.toContain("秘密行程内容");

    const ciphertext = await readFile(
      path.join(conversationsDir(dir), `${created.id}.enc`),
      "utf8",
    );
    expect(ciphertext).not.toContain("秘密行程内容");
  });

  it("owner 摘要只含本人会话，标题从密文投影且不泄露 userId/messages", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
    const alice = await store.create({ userId: USER_A, itineraryId: "itin-a" });
    await store.create({ userId: USER_B, itineraryId: null });

    const updatedAt = "2026-02-01T00:00:00.000Z";
    await store.update(alice.id, (conversation) => ({
      ...conversation,
      title: "北京亲子游",
      titleSource: "auto",
      titleStatus: "ready",
      updatedAt,
    }));

    const summaries = await store.listByUser(USER_A);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toEqual({
      id: alice.id,
      itineraryId: "itin-a",
      createdAt: alice.createdAt,
      updatedAt,
      title: "北京亲子游",
      titleSource: "auto",
      titleStatus: "ready",
    });
    expect(summaries[0]).not.toHaveProperty("userId");
    expect(summaries[0]).not.toHaveProperty("messages");

    // 其他用户仍只见自己的空标题会话。
    const bobSummaries = await store.listByUser(USER_B);
    expect(bobSummaries).toHaveLength(1);
    expect(bobSummaries[0]).toMatchObject({
      title: null,
      titleSource: null,
      titleStatus: "pending",
    });

    // 标题不得进入明文索引。
    const indexRaw = await readFile(path.join(conversationsDir(dir), "index.json"), "utf8");
    expect(indexRaw).not.toContain("北京亲子游");
    expect(indexRaw).not.toContain("title");
  });

  it("并发 update 串行合并标题与消息，保留 createdAt 与消息顺序", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
    const created = await store.create({ userId: USER_A, itineraryId: null });

    await Promise.all([
      store.update(created.id, (conversation) => ({
        ...conversation,
        title: "手动标题",
        titleSource: "manual",
        titleStatus: "ready",
        updatedAt: "2026-02-01T00:00:00.000Z",
      })),
      store.update(created.id, (conversation) => ({
        ...conversation,
        messages: [
          ...conversation.messages,
          msg("user", "后写入的消息", "2026-02-01T00:00:01.000Z"),
        ],
        updatedAt: "2026-02-01T00:00:01.000Z",
      })),
    ]);

    await expect(store.get(created.id)).resolves.toMatchObject({
      title: "手动标题",
      titleSource: "manual",
      titleStatus: "ready",
      createdAt: created.createdAt,
      updatedAt: "2026-02-01T00:00:01.000Z",
      messages: [{ role: "user", text: "后写入的消息" }],
    });
  });

  it("update 对不存在会话返回 null 且不调用 mutator", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
    const mutator = vi.fn((conversation: Conversation) => conversation);

    await expect(store.update("missing", mutator)).resolves.toBeNull();
    expect(mutator).not.toHaveBeenCalled();
  });

  it("mutator 返回 null 时 update 返回 null 且不落盘", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
    const created = await store.create({ userId: USER_A, itineraryId: null });
    const file = path.join(conversationsDir(dir), `${created.id}.enc`);
    const before = await readFile(file, "utf8");

    await expect(store.update(created.id, () => null)).resolves.toBeNull();
    expect(await readFile(file, "utf8")).toBe(before);
  });

  it("密文损坏时 get/list/update 抛错，不静默返回空", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
    const record: LegacyRecord = {
      id: "broken-1",
      userId: USER_A,
      itineraryId: null,
      messages: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    await seedLegacy(dir, [record]);
    await writeFile(
      path.join(conversationsDir(dir), "broken-1.enc"),
      "not-valid-ciphertext",
      "utf8",
    );

    await expect(store.get("broken-1")).rejects.toThrow();
    await expect(store.listByUser(USER_A)).rejects.toThrow();
    await expect(store.update("broken-1", (conversation) => conversation)).rejects.toThrow();
  });

  it("并发 create 共享写队列，不丢索引条目", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });

    const created = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        store.create({
          userId: USER_A,
          itineraryId: null,
          messages: [msg("user", `消息${index}`, "2026-01-01T00:00:00.000Z")],
        }),
      ),
    );

    expect(new Set(created.map((conversation) => conversation.id)).size).toBe(10);
    await expect(store.listByUser(USER_A)).resolves.toHaveLength(10);
    const index = JSON.parse(
      await readFile(path.join(conversationsDir(dir), "index.json"), "utf8"),
    ) as unknown[];
    expect(index).toHaveLength(10);
  });

  it("索引始终按 createdAt 排序，更新旧会话不改变顺序", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
    await seedLegacy(
      dir,
      [
        {
          id: "legacy-old",
          userId: USER_A,
          itineraryId: null,
          messages: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "legacy-new",
          userId: USER_A,
          itineraryId: null,
          messages: [],
          createdAt: "2026-01-02T00:00:00.000Z",
          updatedAt: "2026-01-02T00:00:00.000Z",
        },
      ],
      ["legacy-new", "legacy-old"],
    );

    await store.update("legacy-old", (conversation) => ({
      ...conversation,
      title: "旧会话标题",
      titleSource: "auto",
      titleStatus: "ready",
    }));

    await expect(store.listByUser(USER_A)).resolves.toMatchObject([
      { id: "legacy-old", title: "旧会话标题" },
      { id: "legacy-new", title: null },
    ]);
    const index = JSON.parse(
      await readFile(path.join(conversationsDir(dir), "index.json"), "utf8"),
    ) as { id: string }[];
    expect(index.map((entry) => entry.id)).toEqual(["legacy-old", "legacy-new"]);
  });

  it("save 旧形状对象后仍以默认标题字段读取", async () => {
    const dir = await makeTempDir();
    const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
    const legacy = {
      id: "saved-legacy",
      userId: USER_A,
      itineraryId: null,
      messages: [msg("assistant", "旧助手消息", "2026-01-01T00:00:00.000Z")],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    } as unknown as Conversation;

    await store.save(legacy);

    await expect(store.get(legacy.id)).resolves.toMatchObject({
      title: null,
      titleSource: null,
      titleStatus: "pending",
      messages: [{ role: "assistant", text: "旧助手消息" }],
    });
    await expect(store.listByUser(USER_A)).resolves.toMatchObject([
      { id: "saved-legacy", title: null, titleSource: null, titleStatus: "pending" },
    ]);
  });
});
