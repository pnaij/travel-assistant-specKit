import express from "express";
import type { Express } from "express";
import type { Env } from "./config/env.js";
import type { HttpClientLike } from "./services/http/client.js";
import { HttpClient } from "./services/http/client.js";
import { createEncryptedStore } from "./storage/index.js";
import { buildModels } from "./services/llm/models.js";
import { createAmapClient } from "./services/amap/amap.js";
import { createQWeatherClient } from "./services/qweather/qweather.js";
import { createTools } from "./agent/tools/index.js";
import { createTravelAgent } from "./agent/agent.js";
import type { TripSeed } from "./agent/context.js";
import { createItineraryService } from "./services/itinerary/itinerary.service.js";
import { createRouter } from "./api/routes.js";
import { errorHandler } from "./api/errors.js";
import type { Itinerary } from "./domain/types.js";

export interface BuildAppOptions {
  env: Env;
  /** 测试时可注入 mock HttpClient，替换真实网络。 */
  httpClient?: HttpClientLike;
}

/** 组装后端应用（DI 边界），便于集成测试注入 faux 模型与 mock 适配器。 */
export function buildApp(options: BuildAppOptions): Express {
  const { env } = options;
  const http = options.httpClient ?? new HttpClient();

  const amap = createAmapClient(http, env.amapKey);
  const qweather = createQWeatherClient(http, env.qweatherKey, { apiHost: env.qweatherHostUrl });
  const tools = createTools({ amap, qweather });

  const { models, model } = buildModels({ deepseekModel: env.deepseekModel });
  const store = createEncryptedStore({ dataDir: env.dataDir, keyBase64: env.travelEncryptionKey });
  const itineraryService = createItineraryService(store);

  const createAgent = (opts: { continuationItinerary?: Itinerary | null; tripSeed?: TripSeed | null }) =>
    createTravelAgent({
      models,
      model,
      tools,
      continuationItinerary: opts.continuationItinerary,
      tripSeed: opts.tripSeed,
    });

  const app = express();
  app.use(express.json());
  app.use("/api", createRouter({ createAgent, itineraryService, store }));
  app.use(errorHandler);
  return app;
}