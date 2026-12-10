import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * 口令哈希（宪法 IV）：scrypt + 每用户随机盐 + timingSafeEqual 常量时间比较。
 *
 * 哈希形态自描述为 `scrypt$N$r$p$salt(b64)$hash(b64)`，校验时从哈希字符串读取
 * 参数，将来调整 KDF 参数时旧哈希仍可校验。参数沿用 research.md R1：
 * N=2^15、r=8、p=1，keylen=64。
 */

const KEY_LENGTH = 64;
const N = 32768;
const R = 8;
const P = 1;
const SALT_BYTES = 16;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

/** 新增口令的合规校验：长度 8–128。 */
export function isValidPassword(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH;
}

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // scrypt 默认 maxmem 为 32MB，N=32768,r=8 需约 32MB，放宽到 64MB 留余量。
    scrypt(
      password,
      salt,
      KEY_LENGTH,
      { N: n, r, p, maxmem: 64 * 1024 * 1024 },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey as Buffer);
      },
    );
  });
}

interface ParsedHash {
  n: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
}

function parseHash(encoded: string): ParsedHash | null {
  const parts = encoded.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) return null;
  if (n <= 0 || r <= 0 || p <= 0) return null;
  return {
    n,
    r,
    p,
    salt: Buffer.from(parts[4] ?? "", "base64"),
    hash: Buffer.from(parts[5] ?? "", "base64"),
  };
}

/** 派生不可逆口令哈希（含盐与参数）。 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

/**
 * 校验口令是否匹配某哈希；常量时间比较，格式非法/参数异常一律返回 false。
 */
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parsed = parseHash(encoded);
  if (!parsed) return false;
  try {
    const derived = await derive(password, parsed.salt, parsed.n, parsed.r, parsed.p);
    if (derived.length !== parsed.hash.length) return false;
    return timingSafeEqual(derived, parsed.hash);
  } catch {
    return false;
  }
}
