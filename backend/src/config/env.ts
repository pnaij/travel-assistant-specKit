import "dotenv/config";
import os from "node:os";
import path from "node:path";

export interface Env {
  /** Base64-encoded 32-byte AES-256 key. Mandatory — missing key is a startup error. */
  travelEncryptionKey: string;
  deepseekApiKey: string;
  deepseekModel: string;
  amapKey: string;
  qweatherKey: string;
  /** 和风专属 API Host，例如 `n52k5r8vdt.re.qweatherapi.com`；来自 QWEATHER_HOST_URL。 */
  qweatherHostUrl: string;
  host: string;
  port: number;
  dataDir: string;
  /** 首位管理员引导用户名（可选；空库时创建首位管理员）。 */
  adminUsername: string;
  /** 首位管理员引导密码（可选）。 */
  adminPassword: string;
}

function read(name: string): string {
  const value = process.env[name];
  return value === undefined ? "" : value.trim();
}

/** Decode and validate the encryption key; throws on missing or malformed keys. */
export function decodeEncryptionKey(base64: string): Buffer {
  if (!base64) {
    throw new Error(
      "缺少 TRAVEL_ENCRYPTION_KEY 环境变量：隐私数据加密密钥未配置，拒绝启动（宪法 IV 禁止明文落盘）。",
    );
  }
  let buffer: Buffer;
  try {
    buffer = Buffer.from(base64, "base64");
  } catch {
    throw new Error("TRAVEL_ENCRYPTION_KEY 不是合法的 base64。");
  }
  if (buffer.length !== 32) {
    throw new Error(
      `TRAVEL_ENCRYPTION_KEY 必须解码为 32 字节（当前 ${buffer.length} 字节）。请用 \`openssl rand -base64 32\` 生成。`,
    );
  }
  return buffer;
}

export function loadEnv(overrides: Partial<Env> = {}): Env {
  const travelEncryptionKey = overrides.travelEncryptionKey ?? read("TRAVEL_ENCRYPTION_KEY");
  // Mandatory; validate eagerly so a missing key fails at boot, not on first write.
  decodeEncryptionKey(travelEncryptionKey);

  const defaultDataDir = path.join(os.homedir(), ".travel-assistant", "data");

  return {
    travelEncryptionKey,
    deepseekApiKey: overrides.deepseekApiKey ?? read("DEEPSEEK_API_KEY"),
    deepseekModel: overrides.deepseekModel ?? (read("DEEPSEEK_MODEL") || "deepseek-flash"),
    amapKey: overrides.amapKey ?? read("AMAP_KEY"),
    qweatherKey: overrides.qweatherKey ?? read("QWEATHER_KEY"),
    qweatherHostUrl: overrides.qweatherHostUrl ?? read("QWEATHER_HOST_URL"),
    host: overrides.host ?? (read("HOST") || "127.0.0.1"),
    port: overrides.port ?? Number(read("PORT") || 3000),
    dataDir: overrides.dataDir ?? (read("DATA_DIR") || defaultDataDir),
    adminUsername: overrides.adminUsername ?? read("ADMIN_USERNAME"),
    adminPassword: overrides.adminPassword ?? read("ADMIN_PASSWORD"),
  };
}
