import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Conversation, ConversationMessage } from "../domain/types.js";
import { decryptUtf8, encrypt } from "../services/crypto/cipher.js";

const INDEX_FILE = "index.json";

/** 会话列表项（对外不含 userId）。 */
export interface ConversationSummary {
  id: string;
  itineraryId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** 明文索引仅含内部 id / 内部 userId（UUID）/ 关联行程与时间戳，不含用户名（宪法 IV）。 */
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
}

/**
 * 会话加密持久化：每个会话一份 `conversations/<id>.enc`（消息正文 + 归属 + 关联行程加密），
 * 另维护最小索引 `conversations/index.json` 用于按用户列举（research.md R4/R7）。
 */
export function createConversationStore(opts: {
  dataDir: string;
  keyBase64: string;
}): ConversationStore {
  const dataDir = opts.dataDir;
  const key = opts.keyBase64;
  const dir = () => path.join(dataDir, "conversations");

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

  async function upsert(conversation: Conversation): Promise<void> {
    const ciphertext = encrypt(JSON.stringify(conversation), key);
    await writeFileAtomic(conversationPath(conversation.id), ciphertext);

    const entries = await readIndex();
    const entry: ConversationIndexEntry = {
      id: conversation.id,
      userId: conversation.userId,
      itineraryId: conversation.itineraryId,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
    };
    const next = entries.filter((e) => e.id !== conversation.id);
    next.push(entry);
    next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    await writeIndex(next);
  }

  return {
    async create(input) {
      const now = new Date().toISOString();
      const conversation: Conversation = {
        id: randomUUID(),
        userId: input.userId,
        itineraryId: input.itineraryId,
        messages: input.messages ?? [],
        createdAt: now,
        updatedAt: now,
      };
      await upsert(conversation);
      return conversation;
    },

    async get(id) {
      try {
        const ciphertext = await readFile(conversationPath(id), "utf8");
        const conversation = JSON.parse(decryptUtf8(ciphertext, key)) as Conversation;
        if (conversation.id !== id) {
          throw new Error(`会话 id 不匹配：期望 ${id}，实际 ${conversation.id}。`);
        }
        return conversation;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },

    async listByUser(userId) {
      const entries = await readIndex();
      return entries
        .filter((entry) => entry.userId === userId)
        .map(({ id, itineraryId, createdAt, updatedAt }) => ({
          id,
          itineraryId,
          createdAt,
          updatedAt,
        }));
    },

    async save(conversation) {
      await upsert(conversation);
    },
  };
}
