import { createModels } from "@earendil-works/pi-ai";
import { fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import type { Itinerary } from "../../src/domain/types.js";
import { createTravelAgent } from "../../src/agent/agent.js";
import { createTools } from "../../src/agent/tools/index.js";
import { createAmapClient } from "../../src/services/amap/amap.js";
import { createQWeatherClient } from "../../src/services/qweather/qweather.js";
import { createEncryptedStore } from "../../src/storage/index.js";
import { createMockHttp, makeTempDir, TEST_KEY } from "../helpers.js";

export function amapFixture(url: string): unknown {
  if (url.includes("/v3/place/text")) {
    return {
      status: "1",
      pois: [{ name: "故宫", type: "风景名胜", address: "北京市东城区", location: "116.397,39.918" }],
    };
  }
  if (url.includes("/v3/geocode/geo")) {
    return { status: "1", geocodes: [{ location: "116.397,39.918" }] };
  }
  if (url.includes("/v3/direction/")) {
    return { status: "1", route: { transits: [{ duration: "1200", distance: "3000" }] } };
  }
  throw new Error(`unexpected amap url: ${url}`);
}

export function qweatherFixture(url: string): unknown {
  if (url.includes("city/lookup")) {
    return { code: "200", location: [{ id: "101010100" }] };
  }
  if (url.includes("weather/")) {
    return {
      code: "200",
      daily: [{ fxDate: "2026-12-03", textDay: "晴", tempMin: "-2", tempMax: "9" }],
    };
  }
  throw new Error(`unexpected qweather url: ${url}`);
}

export async function buildWorld() {
  const faux = fauxProvider();
  const models = createModels();
  models.setProvider(faux.provider);
  const model = faux.getModel();

  const amap = createAmapClient(createMockHttp(amapFixture), "amap-key");
  const qweather = createQWeatherClient(createMockHttp(qweatherFixture), "qweather-key", {
    apiHost: "https://abcxyz.qweatherapi.com",
  });
  const tools = createTools({ amap, qweather });

  const store = createEncryptedStore({ dataDir: await makeTempDir(), keyBase64: TEST_KEY });

  const makeAgent = (continuationItinerary?: Itinerary | null) =>
    createTravelAgent({ models, model, tools, continuationItinerary });

  return { faux, store, makeAgent };
}