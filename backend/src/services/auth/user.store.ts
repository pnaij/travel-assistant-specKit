import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Role, User } from "../../domain/types.js";
import { WriteQueue } from "../../storage/write-queue.js";
import { decryptUtf8, encrypt } from "../crypto/cipher.js";

const USERS_FILE = "users.enc";

/** 用户名冲突（仅在创建时抛出，路由映射为 409 CONFLICT）。 */
export class UsernameExistsError extends Error {
  constructor() {
    super("用户名已存在。");
    this.name = "UsernameExistsError";
  }
}

/** 用户名合法性：去首尾空白后 3–64 位字母/数字/点/下划线/连字符。 */
export function isValidUsername(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 64) return false;
  return /^[\p{L}\p{N}._-]+$/u.test(trimmed);
}

/** 规范化：去首尾空白 + 统一小写（唯一性比较均基于此）。 */
export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export interface CreateUserInput {
  username: string;
  passwordHash: string;
  role?: Role;
}

export interface UserStore {
  create(input: CreateUserInput): Promise<User>;
  findByUsername(username: string): Promise<User | null>;
  getById(id: string): Promise<User | null>;
  list(): Promise<User[]>;
  count(): Promise<number>;
  setRole(id: string, role: Role): Promise<User>;
  setPassword(id: string, passwordHash: string): Promise<User>;
  resetPassword(id: string, passwordHash: string): Promise<User>;
  /**
   * 原子读—改—写：在串行写队列内读取完整用户列表，交给 operation 计算新列表与
   * 调用方结果，成功后整体加密写回；operation 抛错时不会落盘。
   * 供账号服务在同一临界区内完成判重、角色不变式检查与写入。
   */
  mutate<T>(operation: (users: User[]) => Promise<{ users: User[]; result: T }>): Promise<T>;
}

/**
 * 加密用户仓库：整份用户列表以单文件 `users.enc` AES-256-GCM 加密落盘
 * （宪法 IV——用户名属身份标识，禁止任何明文索引）。规模为数十量级，
 * 「解密 → 线性扫描 → 修改 → 重加密写回」成本可忽略，且 username 绝不落明文。
 */
export function createUserStore(opts: { dataDir: string; keyBase64: string }): UserStore {
  const dataDir = opts.dataDir;
  const key = opts.keyBase64;
  const writeQueue = new WriteQueue();

  function filePath(): string {
    return path.join(dataDir, USERS_FILE);
  }

  async function readUsers(): Promise<User[]> {
    try {
      const ciphertext = await readFile(filePath(), "utf8");
      const parsed = JSON.parse(decryptUtf8(ciphertext, key));
      return Array.isArray(parsed) ? (parsed as User[]) : [];
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }
  }

  async function writeUsers(users: User[]): Promise<void> {
    await mkdir(dataDir, { recursive: true });
    const ciphertext = encrypt(JSON.stringify(users), key);
    const tmp = path.join(dataDir, `${USERS_FILE}.tmp-${process.pid}-${randomUUID()}`);
    await writeFile(tmp, ciphertext, "utf8");
    await rename(tmp, filePath());
  }

  /** 队列内的原子读改写；失败不写盘且不阻塞后续任务。 */
  async function mutateUsers<T>(
    operation: (users: User[]) => Promise<{ users: User[]; result: T }>,
  ): Promise<T> {
    return writeQueue.run(async () => {
      const users = await readUsers();
      const { users: nextUsers, result } = await operation(users);
      await writeUsers(nextUsers);
      return result;
    });
  }

  async function patchUser(id: string, patch: (user: User) => User): Promise<User> {
    return mutateUsers(async (users) => {
      const index = users.findIndex((user) => user.id === id);
      if (index < 0) throw new Error("用户不存在。");
      const updated: User = {
        ...patch(users[index] as User),
        updatedAt: new Date().toISOString(),
      };
      const nextUsers = [...users];
      nextUsers[index] = updated;
      return { users: nextUsers, result: updated };
    });
  }

  return {
    async create(input) {
      return mutateUsers(async (users) => {
        const normalized = normalizeUsername(input.username);
        const existing = users.find((user) => normalizeUsername(user.username) === normalized);
        if (existing) throw new UsernameExistsError();
        const now = new Date().toISOString();
        const user: User = {
          id: randomUUID(),
          username: normalized,
          passwordHash: input.passwordHash,
          role: input.role ?? "user",
          createdAt: now,
          updatedAt: now,
        };
        return { users: [...users, user], result: user };
      });
    },

    async findByUsername(raw) {
      const normalized = normalizeUsername(raw);
      const users = await readUsers();
      return users.find((user) => normalizeUsername(user.username) === normalized) ?? null;
    },

    async getById(id) {
      const users = await readUsers();
      return users.find((user) => user.id === id) ?? null;
    },

    async list() {
      return readUsers();
    },

    async count() {
      return (await readUsers()).length;
    },

    async setRole(id, role) {
      return patchUser(id, (user) => ({ ...user, role }));
    },

    async setPassword(id, passwordHash) {
      return patchUser(id, (user) => ({ ...user, passwordHash }));
    },

    async resetPassword(id, passwordHash) {
      return patchUser(id, (user) => ({ ...user, passwordHash }));
    },

    mutate(operation) {
      return mutateUsers(operation);
    },
  };
}
