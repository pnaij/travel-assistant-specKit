import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Itinerary, ItineraryStatus } from "../domain/types.js";
import { decryptUtf8, encrypt } from "../services/crypto/cipher.js";
import { logger } from "../services/logging.js";

/** 最小非敏感索引条目：内部 id/ownerId（UUID） / status / 时间戳 / 天数（宪法 IV，严禁明文位置）。 */
export interface ItineraryIndexEntry {
  id: string;
  ownerId: string;
  status: ItineraryStatus;
  createdAt: string;
  updatedAt: string;
  /** 行程天数（非敏感纯数字，用于列表摘要；旧索引条目可能缺失）。 */
  days?: number;
}

export interface EncryptedStore {
  save(itinerary: Itinerary): Promise<void>;
  load(id: string): Promise<Itinerary | null>;
  list(): Promise<ItineraryIndexEntry[]>;
  remove(id: string): Promise<boolean>;
  readonly dataDir: string;
}

const INDEX_FILE = "index.json";

export function createEncryptedStore(opts: { dataDir: string; keyBase64: string }): EncryptedStore {
  const dataDir = opts.dataDir;
  const key = opts.keyBase64;

  function indexPath(): string {
    return path.join(dataDir, INDEX_FILE);
  }

  function itineraryPath(id: string): string {
    return path.join(dataDir, `${id}.enc`);
  }

  async function readIndex(): Promise<ItineraryIndexEntry[]> {
    try {
      const raw = await readFile(indexPath(), "utf8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ItineraryIndexEntry[]) : [];
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }
  }

  async function writeIndex(entries: ItineraryIndexEntry[]): Promise<void> {
    await mkdir(dataDir, { recursive: true });
    await writeFile(indexPath(), JSON.stringify(entries, null, 2), "utf8");
  }

  async function writeFileAtomic(file: string, content: string): Promise<void> {
    await mkdir(dataDir, { recursive: true });
    const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
    await writeFile(tmp, content, "utf8");
    await rename(tmp, file);
  }

  return {
    dataDir,

    async save(itinerary) {
      const ciphertext = encrypt(JSON.stringify(itinerary), key);
      await writeFileAtomic(itineraryPath(itinerary.id), ciphertext);
      const entries = await readIndex();
      const entry: ItineraryIndexEntry = {
        id: itinerary.id,
        ownerId: itinerary.userId,
        status: itinerary.status,
        createdAt: itinerary.createdAt,
        updatedAt: itinerary.updatedAt,
        days: itinerary.days,
      };
      const next = entries.filter((e) => e.id !== itinerary.id);
      next.push(entry);
      next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      await writeIndex(next);
      logger.info(`已加密保存行程 ${itinerary.id}（${itinerary.days} 天）`);
    },

    async load(id) {
      try {
        const ciphertext = await readFile(itineraryPath(id), "utf8");
        const plaintext = decryptUtf8(ciphertext, key);
        const itinerary = JSON.parse(plaintext) as Itinerary;
        if (itinerary.id !== id) {
          throw new Error(`行程 id 不匹配：期望 ${id}，实际 ${itinerary.id}。`);
        }
        return itinerary;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },

    async list() {
      return readIndex();
    },

    async remove(id) {
      try {
        await unlink(itineraryPath(id));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
        throw err;
      }
      const entries = await readIndex();
      await writeIndex(entries.filter((e) => e.id !== id));
      logger.info(`已删除行程 ${id}`);
      return true;
    },
  };
}
