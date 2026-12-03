# 部署与上云说明

本项目为「前后端分离 + 内嵌 Pi Agent」架构：

- 后端：TypeScript + Express，基于 `@earendil-works/pi-agent-core`/`pi-ai`/`pi-schema`；
- 前端：React 18 + Vite（静态资源，开发时经 Vite 代理 `/api` 到后端）；
- 存储：本地加密文件存储（AES-256-GCM，默认 `~/.travel-assistant/data/`）。

## 环境变量

后端运行必需/可选的环境变量（`backend/.env`，参考 `backend/.env.example`）：

| 变量 | 必填 | 说明 |
|------|------|------|
| `TRAVEL_ENCRYPTION_KEY` | 是 | 32 字节 base64；`openssl rand -base64 32`；缺失即拒绝启动（宪法 IV） |
| `DEEPSEEK_API_KEY` | 是（真实 LLM） | DeepSeek 密钥 |
| `AMAP_KEY` | 否 | 高德 Web 服务密钥；缺失时相关工具返回可理解失败 |
| `QWEATHER_KEY` | 否 | 和风天气密钥 |
| `DEEPSEEK_MODEL` | 否 | 默认 `deepseek-flash`，备选 `deepseek-v4-pro` |
| `HOST` | 否 | 默认 `127.0.0.1` |
| `PORT` | 否 | 默认 `3000` |
| `DATA_DIR` | 否 | 密文数据目录，默认 `~/.travel-assistant/data` |

## 本地运行

```bash
cd backend && npm install && cp .env.example .env   # 填入密钥
npm run dev          # http://127.0.0.1:3000/api

cd ../frontend && npm install
npm run dev          # http://localhost:5173（Vite 代理 /api → 3000）
```

## 容器化（预留下阶段硬化）

```bash
docker build -t travel-assistant-backend ./backend
docker run --rm -p 3000:3000 \
  -e DEEPSEEK_API_KEY=... \
  -e AMAP_KEY=... \
  -e QWEATHER_KEY=... \
  -e TRAVEL_ENCRYPTION_KEY=$(openssl rand -base64 32) \
  -v travel-data:/root/.travel-assistant/data \
  travel-assistant-backend
```

前端 `cd frontend && npm run build` 产出静态文件，交由任意静态托管（Nginx/CDN/对象存储），并将 `/api` 反代到后端。

> 注：当前 Dockerfile 以 `tsx` 直接解释执行 TypeScript，便于快速上云。生产硬化建议在后续引入打包器（esbuild/tsup）产出单文件并 `npm ci --omit=dev`，缩小镜像与攻击面。

## 数据与隐私

- 每份行程单独加密为 `<id>.enc`，索引仅含 `id/status/createdAt/updatedAt`，不含目的地/位置。
- 密钥经环境变量注入，禁止硬编码或提交仓库；生产与开发使用独立密钥。
- 删除端点 `DELETE /api/itineraries/:id` 不可恢复；导出端点 `GET /api/itineraries/:id/export` 由用户主动触发。