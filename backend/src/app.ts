import express from "express";
import type { Express } from "express";
import { createTravelAgent } from "./agent/agent.js";
import { createTools } from "./agent/tools/index.js";
import { createAuthRouter } from "./api/auth.routes.js";
import { errorHandler } from "./api/errors.js";
import { type RouteDeps, createRouter } from "./api/routes.js";
import { createUsersRouter } from "./api/users.routes.js";
import type { Env } from "./config/env.js";
import { createAmapClient } from "./services/amap/amap.js";
import { createAuthService } from "./services/auth/auth.service.js";
import { createUserStore, isValidUsername } from "./services/auth/user.store.js";
import {
  type TitleGenerator,
  createPiTitleGenerator,
} from "./services/conversations/pi-title-generator.js";
import {
  createChatWriteCoordinator,
  createTitleService,
} from "./services/conversations/title.service.js";
import { hashPassword } from "./services/crypto/password.js";
import type { HttpClientLike } from "./services/http/client.js";
import { HttpClient } from "./services/http/client.js";
import { createItineraryService } from "./services/itinerary/itinerary.service.js";
import { buildModels } from "./services/llm/models.js";
import { logger } from "./services/logging.js";
import { createQWeatherClient } from "./services/qweather/qweather.js";
import { createAccountService } from "./services/users/account.service.js";
import { createConversationStore } from "./storage/conversation.store.js";
import { createEncryptedStore } from "./storage/index.js";

export interface BuildAppOptions {
  env: Env;
  /** 测试时可注入 mock HttpClient，替换真实网络。 */
  httpClient?: HttpClientLike;
  /** 测试时可注入 Agent 工厂（faux 模型），覆盖默认的 DeepSeek 装配。 */
  createAgent?: RouteDeps["createAgent"];
  /** 测试时可注入 fake 标题生成器。 */
  titleGenerator?: TitleGenerator;
}

/** 空库且已配置引导账密时创建首位管理员；未配置则跳过（系统无账号可用）。 */
async function bootstrapFirstAdmin(opts: {
  env: Env;
  createUser: (input: {
    username: string;
    passwordHash: string;
    role: "admin";
  }) => Promise<unknown>;
  count: () => Promise<number>;
}): Promise<void> {
  try {
    if ((await opts.count()) > 0) return;
    const { adminUsername, adminPassword } = opts.env;
    if (!adminUsername || !adminPassword) {
      logger.warn("用户仓库为空但未配置 ADMIN_USERNAME / ADMIN_PASSWORD，尚无可用账号。");
      return;
    }
    if (!isValidUsername(adminUsername)) {
      logger.warn(
        "ADMIN_USERNAME 不合法（需 3–64 位字母/数字/点/下划线/连字符），跳过首位管理员创建。",
      );
      return;
    }
    const passwordHash = await hashPassword(adminPassword);
    await opts.createUser({ username: adminUsername, passwordHash, role: "admin" });
    logger.info("已创建首位管理员账号。");
  } catch (err) {
    logger.error(`首位管理员创建失败：${err instanceof Error ? err.name : ""}`);
    throw err;
  }
}

/** 组装后端应用（DI 边界），便于集成测试注入 faux 模型与 mock 适配器。 */
export async function buildApp(options: BuildAppOptions): Promise<Express> {
  const { env } = options;
  const http = options.httpClient ?? new HttpClient();

  const store = createEncryptedStore({ dataDir: env.dataDir, keyBase64: env.travelEncryptionKey });
  const itineraryService = createItineraryService(store);
  const userStore = createUserStore({ dataDir: env.dataDir, keyBase64: env.travelEncryptionKey });
  const authService = createAuthService({ userStore });
  const accountService = createAccountService({
    userStore,
    revokeUserTokens: (userId) => authService.revokeUserTokens(userId),
  });
  const conversationStore = createConversationStore({
    dataDir: env.dataDir,
    keyBase64: env.travelEncryptionKey,
  });
  const chatWriteCoordinator = createChatWriteCoordinator();
  const titleService = createTitleService({
    conversationStore,
    titleGenerator: options.titleGenerator ?? createPiTitleGenerator(),
    waitForChatWrite: (conversationId) => chatWriteCoordinator.wait(conversationId),
  });

  const makeAgent: RouteDeps["createAgent"] =
    options.createAgent ??
    ((opts) => {
      const amap = createAmapClient(http, env.amapKey);
      const qweather = createQWeatherClient(http, env.qweatherKey, {
        apiHost: env.qweatherHostUrl,
      });
      const tools = createTools({ amap, qweather });
      const { models, model } = buildModels({ deepseekModel: env.deepseekModel });
      return createTravelAgent({
        models,
        model,
        tools,
        continuationItinerary: opts.continuationItinerary,
        tripSeed: opts.tripSeed,
        history: opts.history,
      });
    });

  await bootstrapFirstAdmin({
    env,
    createUser: (i) => userStore.create(i),
    count: () => userStore.count(),
  });

  const app = express();
  app.use(express.json());
  app.use("/api", createAuthRouter({ authService, userStore }));
  app.use("/api", createUsersRouter({ authService, userStore, accountService }));
  app.use(
    "/api",
    createRouter({
      createAgent: makeAgent,
      itineraryService,
      store,
      authService,
      conversationStore,
      titleService,
      chatWriteCoordinator,
    }),
  );
  app.use(errorHandler);
  return app;
}
