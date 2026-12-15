import { createModels } from "@earendil-works/pi-ai";
import { fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import type { Express } from "express";
import request from "supertest";
import { createTravelAgent } from "../../src/agent/agent.js";
import { createTools } from "../../src/agent/tools/index.js";
import { buildApp } from "../../src/app.js";
import type { Env } from "../../src/config/env.js";
import { createAmapClient } from "../../src/services/amap/amap.js";
import type { TitleGenerator } from "../../src/services/conversations/pi-title-generator.js";
import { createQWeatherClient } from "../../src/services/qweather/qweather.js";
import { createEncryptedStore } from "../../src/storage/index.js";
import type { EncryptedStore } from "../../src/storage/index.js";
import { TEST_KEY, createMockHttp, makeTempDir } from "../helpers.js";
import { amapFixture, qweatherFixture } from "./world.js";

export interface LoginResult {
  token: string;
  user: { id: string; username: string; role: "admin" | "user" };
}

export interface AuthedWorld {
  app: Express;
  store: EncryptedStore;
  env: Env;
  faux: ReturnType<typeof fauxProvider>;
  admin: LoginResult;
}

export const DEFAULT_ADMIN = { username: "admin", password: "admin-password-123" };

/** 组装带认证的集成测试应用：faux 模型 + 首位管理员引导。 */
export async function buildAuthedWorld(
  opts: {
    adminUsername?: string;
    adminPassword?: string;
    titleGenerator?: TitleGenerator;
  } = {},
): Promise<AuthedWorld> {
  const faux = fauxProvider();
  const models = createModels();
  models.setProvider(faux.provider);
  const model = faux.getModel();

  const amap = createAmapClient(createMockHttp(amapFixture), "amap-key");
  const qweather = createQWeatherClient(createMockHttp(qweatherFixture), "qweather-key", {
    apiHost: "https://abcxyz.qweatherapi.com",
  });
  const tools = createTools({ amap, qweather });

  const adminUsername = opts.adminUsername ?? DEFAULT_ADMIN.username;
  const adminPassword = opts.adminPassword ?? DEFAULT_ADMIN.password;
  const dataDir = await makeTempDir();

  const env: Env = {
    travelEncryptionKey: TEST_KEY,
    deepseekApiKey: "test",
    deepseekModel: "test-model",
    amapKey: "amap-key",
    qweatherKey: "qweather-key",
    qweatherHostUrl: "https://abcxyz.qweatherapi.com",
    host: "127.0.0.1",
    port: 0,
    dataDir,
    adminUsername,
    adminPassword,
  };

  const store = createEncryptedStore({ dataDir, keyBase64: TEST_KEY });

  const app = await buildApp({
    env,
    titleGenerator: opts.titleGenerator,
    createAgent: (opts) =>
      createTravelAgent({
        models,
        model,
        tools,
        continuationItinerary: opts.continuationItinerary,
        tripSeed: opts.tripSeed,
        history: opts.history,
      }),
  });

  const admin = await login(app, adminUsername, adminPassword);

  return { app, store, env, faux, admin };
}

export async function login(
  app: Express,
  username: string,
  password: string,
): Promise<LoginResult> {
  const res = await request(app).post("/api/auth/login").send({ username, password });
  if (res.status !== 200) {
    throw new Error(`登录失败（${res.status}）：${JSON.stringify(res.body)}`);
  }
  return res.body as LoginResult;
}

export async function createUser(
  app: Express,
  adminToken: string,
  username: string,
  password: string,
): Promise<LoginResult> {
  const res = await request(app)
    .post("/api/users")
    .set("Authorization", `Bearer ${adminToken}`)
    .send({ username, password });
  if (res.status !== 201) {
    throw new Error(`创建用户失败（${res.status}）：${JSON.stringify(res.body)}`);
  }
  return login(app, username, password);
}
