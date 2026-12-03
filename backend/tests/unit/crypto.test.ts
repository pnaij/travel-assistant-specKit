import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptUtf8, encrypt, keyFromBase64 } from "../../src/services/crypto/cipher.js";

const key = Buffer.from(randomBytes(32)).toString("base64");

describe("cipher（AES-256-GCM）", () => {
  it("加解密往返成功且密文不含明文", () => {
    const plaintext = JSON.stringify({ destination: "北京", days: 3, location: "东城区" });
    const ciphertext = encrypt(plaintext, key);
    expect(ciphertext).not.toContain("北京");
    expect(ciphertext).not.toContain("东城区");
    expect(decryptUtf8(ciphertext, key)).toBe(plaintext);
  });

  it("缺失密钥即抛错，不降级明文", () => {
    expect(() => keyFromBase64("")).toThrow(/缺失/);
    expect(() => encrypt("x", "")).toThrow(/缺失/);
  });

  it("密钥长度错误即抛错", () => {
    const shortKey = Buffer.from(randomBytes(16)).toString("base64");
    expect(() => keyFromBase64(shortKey)).toThrow(/长度/);
  });

  it("错误密钥无法解密", () => {
    const otherKey = Buffer.from(randomBytes(32)).toString("base64");
    const ciphertext = encrypt("hello", key);
    expect(() => decryptUtf8(ciphertext, otherKey)).toThrow();
  });

  it("篡改密文无法通过认证", () => {
    const ciphertext = encrypt("hello", key);
    const buffer = Buffer.from(ciphertext, "base64");
    buffer[buffer.length - 1] ^= 0xff;
    expect(() => decryptUtf8(buffer.toString("base64"), key)).toThrow();
  });
});