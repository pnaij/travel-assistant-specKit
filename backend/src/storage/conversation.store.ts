import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  Conversation,
  ConversationMessage,
  TitleSource,
  TitleStatus,
} from "../domain/types.js";
import { decryptUtf8, encrypt } from "../services/crypto/cipher.js";
import { WriteQueue } from "./write-queue.js";

const INDEX_FILE = "index.json";

/** 会话列表项（对外不含 userId）。 */
export interface ConversationSummary {
  id: string;
  itineraryId: string | null;
  createdAt: string;
  updatedAt: string;
  title: string | null;
  titleSource: TitleSource | null;
  titleStatus: TitleStatus | "generating";
}

/** 明文索引仅含内部 id / 内部 userId（UUID）/ 关联行程与时间戳，不含标题（宪法 IV）。 */
interface ConversationIndexEntry {
  id: string;
  userId: string;
  itineraryId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationStore {
  create(input: {
    userId: string;
    itineraryId: string | null;
    messages?: ConversationMessage[];
  }): Promise<Conversation>;
  get(id: string): Promise<Conversation | null>;
  listByUser(userId: string): Promise<ConversationSummary[]>;
  save(conversation: Conversation): Promise<void>;
  /**
   * 队列内「读 → 改 → 写」：mutator 返回 null 时不落盘并返回 null。
   * 与 create/save 共享同一 WriteQueue，避免标题与消息并发写互相覆盖。
   */
  update(
    id: string,
    mutator: (conversation: Conversation) => Conversation | null,
  ): Promise<Conversation | null>;
}

/** 旧密文/旧对象缺标题字段时的默认投影；不做批量回填。 */
function normalizeConversation(raw: Conversation): Conversation {
  return {
    ...raw,
    title: typeof raw.title === "string" ? raw.title : null,
    titleSource: raw.titleSource ?? null,
    titleStatus: raw.titleStatus ?? "pending",
  };
}

function toSummary(conversation: Conversation): ConversationSummary {
  return {
    id: conversation.id,
    itineraryId: conversation.itineraryId,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    title: conversation.title,
    titleSource: conversation.titleSource,
    titleStatus: conversation.titleStatus,
  };
}

/**
 * 会话加密持久化：每个会话一份 `conversations/<id>.enc`（消息正文 + 归属 + 标题加密），
 * 另维护最小索引 `conversations/index.json` 用于按用户列举（research.md R4/R7）。
 * create/save/update 共享进程内串行写队列，保证同一会话的读改写不丢字段。
 */
export function createConversationStore(opts: {
  dataDir: string;
  keyBase64: string;
}): ConversationStore {
  const dataDir = opts.dataDir;
  const key = opts.keyBase64;
  const dir = () => path.join(dataDir, "conversations");
  const writeQueue = new WriteQueue();

  function indexPath(): string {
    return path.join(dir(), INDEX_FILE);
  }

  function conversationPath(id: string): string {
    return path.join(dir(), `${id}.enc`);
  }

  async function readIndex(): Promise<ConversationIndexEntry[]> {
    try {
      const raw = await readFile(indexPath(), "utf8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ConversationIndexEntry[]) : [];
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }
  }

  async function writeIndex(entries: ConversationIndexEntry[]): Promise<void> {
    await mkdir(dir(), { recursive: true });
    await writeFile(indexPath(), JSON.stringify(entries, null, 2), "utf8");
  }

  async function writeFileAtomic(file: string, content: string): Promise<void> {
    await mkdir(dir(), { recursive: true });
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
    await writeFile(tmp, content, "utf8");
    await rename(tmp, file);
  }

  /** 解密读取；仅「文件不存在」返回 null，密文损坏/密钥错误原样抛出。 */
  async function readConversation(id: string): Promise<Conversation | null> {
    let ciphertext: string;
    try {
      ciphertext = await readFile(conversationPath(id), "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
    const conversation = normalizeConversation(
      JSON.parse(decryptUtf8(ciphertext, key)) as Conversation,
    );
    if (conversation.id !== id) {
      throw new Error(`会话 id 不匹配：期望 ${id}，实际 ${conversation.id}。`);
    }
    return conversation;
  }

  async function upsert(conversation: Conversation): Promise<void> {
    const normalized = normalizeConversation(conversation);
    const ciphertext = encrypt(JSON.stringify(normalized), key);
    await writeFileAtomic(conversationPath(normalized.id), ciphertext);

    const entries = await readIndex();
    const entry: ConversationIndexEntry = {
      id: normalized.id,
      userId: normalized.userId,
      itineraryId: normalized.itineraryId,
      createdAt: normalized.createdAt,
      updatedAt: normalized.updatedAt,
    };
    const next = entries.filter((e) => e.id !== normalized.id);
    next.push(entry);
    next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    await writeIndex(next);
  }

  return {
    async create(input) {
      return writeQueue.run(async () => {
        const now = new Date().toISOString();
        const conversation: Conversation = {
          id: randomUUID(),
          userId: input.userId,
          itineraryId: input.itineraryId,
          messages: input.messages ?? [],
          title: null,
          titleSource: null,
          titleStatus: "pending",
          createdAt: now,
          updatedAt: now,
        };
        await upsert(conversation);
        return conversation;
      });
    },

    async get(id) {
      return readConversation(id);
    },

    async listByUser(userId) {
      const entries = await readIndex();
      const owned = entries.filter((entry) => entry.userId === userId);
      return Promise.all(
        owned.map(async (entry) => {
          const conversation = await readConversation(entry.id);
          if (!conversation) throw new Error(`会话密文缺失：${entry.id}`);
          // 索引被篡改/归属不一致时宁可报错，也不泄露他人标题。
          if (conversation.userId !== userId) {
            throw new Error(`会话归属不一致：${entry.id}`);
          }
          return toSummary(conversation);
        }),
      );
    },

    async save(conversation) {
      await writeQueue.run(() => upsert(conversation));
    },

    async update(id, mutator) {
      return writeQueue.run(async () => {
        const current = await readConversation(id);
        if (!current) return null;
        const next = mutator(current);
        if (!next) return null;
        if (next.id !== id) {
          throw new Error("会话更新不得修改 id。");
        }
        const normalized = normalizeConversation(next);
        await upsert(normalized);
        return normalized;
      });
    },
  };
}
