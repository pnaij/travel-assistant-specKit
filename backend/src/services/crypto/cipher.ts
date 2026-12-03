import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

/**
 * Decode and validate a base64 AES-256 key. Throws on missing/invalid keys;
 * never falls back to plaintext (宪法 IV).
 */
export function keyFromBase64(base64: string): Buffer {
  if (!base64) {
    throw new Error("加密密钥缺失：TRAVEL_ENCRYPTION_KEY 未配置，禁止明文落盘。");
  }
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length !== KEY_BYTES) {
    throw new Error(`加密密钥长度错误：期望 ${KEY_BYTES} 字节，实际 ${buffer.length} 字节。`);
  }
  return buffer;
}

/**
 * AES-256-GCM encrypt. Returns a compact base64 payload:
 * `base64(iv || authTag || ciphertext)`.
 */
export function encrypt(plaintext: string | Buffer, keyBase64: string): string {
  const key = keyFromBase64(keyBase64);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const input = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext, "utf8");
  const ciphertext = Buffer.concat([cipher.update(input), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString("base64");
}

/**
 * AES-256-GCM decrypt. Inverse of {@link encrypt}; throws on tampered data or
 * a wrong key.
 */
export function decrypt(payload: string, keyBase64: string): Buffer {
  const key = keyFromBase64(keyBase64);
  const combined = Buffer.from(payload, "base64");
  if (combined.length < IV_BYTES + TAG_BYTES) {
    throw new Error("密文数据损坏：长度非法。");
  }
  const iv = combined.subarray(0, IV_BYTES);
  const authTag = combined.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = combined.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function decryptUtf8(payload: string, keyBase64: string): string {
  return decrypt(payload, keyBase64).toString("utf8");
}