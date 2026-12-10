import { buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { logger } from "./services/logging.js";

const env = loadEnv();
const app = await buildApp({ env });

app.listen(env.port, env.host, () => {
  logger.info(`旅行助手后端已启动：http://${env.host}:${env.port}/api`);
});
