import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationMessage } from "../../src/domain/types.js";
import type { TitleGenerator } from "../../src/services/conversations/pi-title-generator.js";
import {
  TitleNotFoundError,
  createTitleService,
} from "../../src/services/conversations/title.service.js";
import { createConversationStore } from "../../src/storage/conversation.store.js";
import { TEST_KEY, makeTempDir } from "../helpers.js";

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function messages(): ConversationMessage[] {
  return [
    { role: "user", text: "想去北京玩三天", ts: "2026-01-01T00:00:00.000Z" },
    { role: "assistant", text: "好的，我来规划", ts: "2026-01-01T00:00:01.000Z" },
  ];
}

function makeGenerator(responses: Array<string | Error>) {
  const calls: ConversationMessage[][] = [];
  const generator: TitleGenerator = {
    async generateTitle({ messages }) {
      calls.push(messages);
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return next ?? "默认标题";
    },
  };
  return { generator, calls };
}

async function makeService(
  generator: TitleGenerator,
  opts: {
    waitForChatWrite?: (conversationId: string) => Promise<void>;
    taskTimeoutMs?: number;
  } = {},
) {
  const dir = await makeTempDir();
  const store = createConversationStore({ dataDir: dir, keyBase64: TEST_KEY });
  const service = createTitleService({
    conversationStore: store,
    titleGenerator: generator,
    waitForChatWrite: opts.waitForChatWrite ?? (() => Promise.resolve()),
    taskTimeoutMs: opts.taskTimeoutMs,
  });
  return { dir, store, service };
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("TitleService（标题状态机）", () => {
  it("空会话返回 200 pending，且不调用生成器", async () => {
    const { generator, calls } = makeGenerator([]);
    const { store, service } = await makeService(generator);
    const conversation = await store.create({ userId: USER_A, itineraryId: null });

    const result = await service.requestTitle(USER_A, conversation.id);
    expect(result.status).toBe(200);
    expect(result.summary).toMatchObject({ title: null, titleStatus: "pending" });
    expect(calls).toHaveLength(0);
  });

  it("有内容且未命名时返回 202，后台完成后持久为 auto/ready", async () => {
    const { generator, calls } = makeGenerator(["北京三日亲子游"]);
    const { store, service } = await makeService(generator);
    const conversation = await store.create({
      userId: USER_A,
      itineraryId: null,
      messages: messages(),
    });

    const result = await service.requestTitle(USER_A, conversation.id);
    expect(result.status).toBe(202);
    expect(result.summary.titleStatus).toBe("generating");

    await vi.waitFor(async () => {
      const current = await store.get(conversation.id);
      expect(current?.title).toBe("北京三日亲子游");
      expect(current?.titleSource).toBe("auto");
      expect(current?.titleStatus).toBe("ready");
    });
    expect(calls).toHaveLength(1);
  });

  it("重复触发复用同一 in-flight 任务，只调用一次模型", async () => {
    let release: (title: string) => void = () => {};
    const first = new Promise<string>((resolve) => {
      release = resolve;
    });
    const { generator } = makeGenerator([first as unknown as string]);
    generator.generateTitle = vi.fn(() => first);
    const { store, service } = await makeService(generator);
    const conversation = await store.create({
      userId: USER_A,
      itineraryId: null,
      messages: messages(),
    });

    const firstResult = await service.requestTitle(USER_A, conversation.id);
    const secondResult = await service.requestTitle(USER_A, conversation.id);
    expect(firstResult.status).toBe(202);
    expect(secondResult.status).toBe(202);
    expect(secondResult.summary.titleStatus).toBe("generating");
    await vi.waitFor(() => expect(generator.generateTitle).toHaveBeenCalledTimes(1));

    release("杭州西湖游");
    await vi.waitFor(async () => {
      expect((await store.listByUser(USER_A))[0]).toMatchObject({
        title: "杭州西湖游",
        titleStatus: "ready",
      });
    });
    expect(generator.generateTitle).toHaveBeenCalledTimes(1);
  });

  it("生成失败转为 failed，再次请求可重试成功", async () => {
    const { generator, calls } = makeGenerator([new Error("模拟失败"), "北京三日游"]);
    const { store, service } = await makeService(generator);
    const conversation = await store.create({
      userId: USER_A,
      itineraryId: null,
      messages: messages(),
    });

    const result = await service.requestTitle(USER_A, conversation.id);
    expect(result.status).toBe(202);
    expect(result.summary.titleStatus).toBe("generating");

    await vi.waitFor(async () => {
      const current = await store.get(conversation.id);
      expect(current?.titleStatus).toBe("failed");
      expect(current?.title).toBeNull();
    });

    const retry = await service.requestTitle(USER_A, conversation.id);
    expect(retry.status).toBe(202);
    await vi.waitFor(async () => {
      expect((await store.listByUser(USER_A))[0]).toMatchObject({
        title: "北京三日游",
        titleStatus: "ready",
      });
    });
    expect(calls).toHaveLength(2);
  });

  it("人工标题覆盖进行中任务，且后续自动请求不再改写", async () => {
    let release: (title: string) => void = () => {};
    const pending = new Promise<string>((resolve) => {
      release = resolve;
    });
    const { generator } = makeGenerator([pending as unknown as string]);
    generator.generateTitle = vi.fn(() => pending);
    const { store, service } = await makeService(generator);
    const conversation = await store.create({
      userId: USER_A,
      itineraryId: null,
      messages: messages(),
    });

    await service.requestTitle(USER_A, conversation.id);
    const manual = await service.putTitle(USER_A, conversation.id, "  人工行程标题  ");
    expect(manual).toMatchObject({
      title: "人工行程标题",
      titleSource: "manual",
      titleStatus: "ready",
    });

    release("旧任务标题");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await store.get(conversation.id))?.title).toBe("人工行程标题");

    const later = await service.requestTitle(USER_A, conversation.id);
    expect(later.status).toBe(200);
    expect(later.summary).toMatchObject({
      title: "人工行程标题",
      titleSource: "manual",
      titleStatus: "ready",
    });
  });

  it("已自动生成的标题再次请求返回 200 且不覆盖", async () => {
    const { generator } = makeGenerator(["第一次标题"]);
    generator.generateTitle = vi.fn(generator.generateTitle);
    const { store, service } = await makeService(generator);
    const conversation = await store.create({
      userId: USER_A,
      itineraryId: null,
      messages: messages(),
    });

    await service.requestTitle(USER_A, conversation.id);
    await vi.waitFor(async () => {
      expect((await store.get(conversation.id))?.titleStatus).toBe("ready");
    });

    const again = await service.requestTitle(USER_A, conversation.id);
    expect(again.status).toBe(200);
    expect(again.summary.title).toBe("第一次标题");
    expect(generator.generateTitle).toHaveBeenCalledTimes(1);
  });

  it("非本人请求统一 TitleNotFoundError", async () => {
    const { generator } = makeGenerator([]);
    const { store, service } = await makeService(generator);
    const conversation = await store.create({
      userId: USER_A,
      itineraryId: null,
      messages: messages(),
    });

    await expect(service.requestTitle(USER_B, conversation.id)).rejects.toBeInstanceOf(
      TitleNotFoundError,
    );
    await expect(service.putTitle(USER_B, conversation.id, "擅自改名")).rejects.toBeInstanceOf(
      TitleNotFoundError,
    );
  });

  it("标题任务先生成等待在途聊天写盘完成，再取已保存消息", async () => {
    let releaseChat = () => {};
    const chatSettled = new Promise<void>((resolve) => {
      releaseChat = resolve;
    });
    let titleStarted = false;
    const generator: TitleGenerator = {
      generateTitle: vi.fn(async () => {
        titleStarted = true;
        return "已有消息标题";
      }),
    };
    const { store, service } = await makeService(generator, {
      waitForChatWrite: () => chatSettled,
    });
    const conversation = await store.create({ userId: USER_A, itineraryId: null });
    await store.update(conversation.id, (current) => ({ ...current, messages: messages() }));

    const requestPromise = service.requestTitle(USER_A, conversation.id);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(titleStarted).toBe(false);

    releaseChat();
    const result = await requestPromise;
    expect(result.status).toBe(202);
    await vi.waitFor(() => expect(titleStarted).toBe(true));
  });

  it("30 秒总时限中止挂起任务并转 failed", async () => {
    const generator: TitleGenerator = {
      generateTitle({ signal }) {
        return new Promise<string>((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            {
              once: true,
            },
          );
        });
      },
    };
    const { store, service } = await makeService(generator, { taskTimeoutMs: 10 });
    const conversation = await store.create({
      userId: USER_A,
      itineraryId: null,
      messages: messages(),
    });

    await service.requestTitle(USER_A, conversation.id);
    await vi.waitFor(async () => {
      const current = await store.get(conversation.id);
      expect(current?.titleStatus).toBe("failed");
    });
  });
});
