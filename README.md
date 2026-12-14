# 旅行助手（Travel Assistant）

旅行助手是一个前后端分离的旅行规划应用：用户通过对话描述目的地、天数、预算与偏好，后端基于 Pi Agent（`@earendil-works/pi-agent-core`）调用 DeepSeek 生成或调整结构化行程，并结合高德地图与和风天气工具获取地点、交通和天气信息。系统支持多用户账号、按用户隔离数据，并将用户、行程与会话以 AES-256-GCM 加密后保存在本地。

## 主要功能

- 对话式行程生成：SSE 流式输出，覆盖景点、酒店、交通、餐饮四类；支持生成中打断。
- 行程调整与续用：在同一会话中继续修改；也可从已保存行程进入继续调整，复用原行程 id。
- 行程管理：列表、详情、JSON 导出、删除；列表仅展示天数、状态、更新时间等非敏感摘要。
- 账号与权限：登录、登出、修改密码；管理员可创建用户、调整角色、重置密码，且不能撤销最后一名管理员。
- 数据隔离：会话、消息、行程均按当前用户过滤，跨用户访问返回 404。
- 本地加密存储：AES-256-GCM 密文落盘；密码使用 scrypt 加盐哈希。
- 前端体验：侧边栏多视图（聊天、我的行程、行程详情、修改密码、用户管理）、Markdown 渲染、明暗主题切换、窄屏适配。

## 技术栈

| 层 | 主要技术 |
|---|---|
| 后端 | Node.js、TypeScript、Express 5、Zod 4、`@earendil-works/pi-agent-core` / `pi-ai` / `pi-schema`、dotenv、tsx、Vitest |
| 前端 | React 18、Vite 5、TypeScript、Tailwind CSS 4、Radix UI / shadcn 风格组件、lucide-react、react-markdown、Vitest + Testing Library |
| 工具链 | npm（三份 lockfile）、Biome（lint / format）、Docker |
| 外部服务 | DeepSeek（LLM）、高德地图 Web 服务、和风天气 |

## 目录结构

```text
travel-assistant-pi/
├── backend/                 # Express API + Pi Agent
│   ├── src/
│   │   ├── agent/           # Agent 装配、系统提示词、工具
│   │   ├── api/             # 路由、认证中间件、错误处理
│   │   ├── config/env.ts    # 环境变量读取与校验
│   │   ├── domain/          # 领域类型
│   │   ├── services/        # LLM、地图、天气、认证、加密、HTTP、行程编排
│   │   ├── storage/         # 行程 / 会话加密存储
│   │   ├── app.ts           # 应用组装（依赖注入边界）
│   │   └── index.ts         # 启动入口
│   ├── tests/               # 单元 + 集成测试
│   ├── .env.example
│   └── Dockerfile
├── frontend/                # React + Vite 单页应用
│   └── src/
│       ├── components/      # UI、聊天、行程、认证、侧边栏
│       ├── views/           # 聊天、行程列表、行程详情
│       ├── services/        # API / 认证请求封装
│       ├── App.tsx
│       └── main.tsx
├── start.sh                 # 一条命令启动前后端开发服务
├── docs/deploy.md           # 部署说明
├── specs/                   # 功能规格与设计文档
├── biome.json
└── package.json             # 根目录聚合脚本
```

## 架构与请求关系

```text
浏览器
  └─ http://localhost:5173  (Vite Dev Server)
       └─ /api/*  ──代理──▶  http://127.0.0.1:3000  (Express)
                                 ├─▶ DeepSeek API（生成 / 调整行程）
                                 ├─▶ 高德地图 API（景点 / 酒店 / 餐厅 / 交通）
                                 ├─▶ 和风天气 API（天气）
                                 └─▶ DATA_DIR（AES-256-GCM 加密文件）
```

- 开发模式下前端只请求同源 `/api`，由 Vite 代理到后端，代理目标硬编码在 `frontend/vite.config.ts`（`http://127.0.0.1:3000`）。
- 后端不提供静态文件服务；生产环境需由 Nginx / CDN 等托管 `frontend/dist`，并将 `/api` 反向代理到后端。
- 后端未启用 CORS 中间件，跨域部署需自行在反向代理层解决同源问题。
- 聊天消息接口使用 SSE，事件类型为 `token`、`itinerary`、`done`、`error`。

主要 API（均以 `/api` 为前缀）：

| 方法与路径 | 说明 | 权限 |
|---|---|---|
| `POST /auth/login` | 登录，返回 Bearer 令牌 | 公开 |
| `POST /auth/logout` | 登出并吊销当前令牌 | 登录用户 |
| `GET /me` | 当前用户信息 | 登录用户 |
| `POST /auth/change-password` | 修改自己的密码 | 登录用户 |
| `GET /users` | 用户列表 | 管理员 |
| `POST /users` | 创建用户 | 管理员 |
| `PATCH /users/:id/role` | 调整角色 | 管理员 |
| `POST /users/:id/reset-password` | 重置密码 | 管理员 |
| `POST /conversations` | 创建会话 | 登录用户 |
| `GET /conversations` | 当前用户会话列表 | 登录用户 |
| `POST /conversations/:id/messages` | 发送消息（SSE） | 登录用户 |
| `GET /conversations/:id/messages` | 会话历史 | 登录用户 |
| `GET /itineraries` | 当前用户行程列表 | 登录用户 |
| `GET /itineraries/:id` | 行程详情 | 登录用户 |
| `GET /itineraries/:id/export` | 导出 JSON | 登录用户 |
| `DELETE /itineraries/:id` | 删除行程 | 登录用户 |

## 环境要求

- Node.js：`backend/package.json` 声明 `"node": ">=22.19"`；根目录与 `frontend/package.json` 未固定版本；`backend/Dockerfile` 使用 `node:22-alpine`。建议使用 Node.js 22.19 或更高版本（本次验证使用 v24.22.1）。
- npm：仓库使用 npm 与 lockfile，不包含 pnpm / yarn 配置。
- `openssl`：仅用于生成加密密钥（可选，也可用其他方式生成 32 字节 base64）。
- 外部服务密钥：完整功能需要 DeepSeek、高德、和风天气的账号与密钥。
- Docker：仅在容器化运行时需要。

## 首次安装

在项目根目录执行：

```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

- 根目录依赖提供 Biome 等开发工具，`npm run lint` / `npm run format` 需要它。
- 后端与前端各自维护独立的 `package-lock.json`，需分别安装。
- 三份 lockfile 均在仓库中，也可在同步的前提下使用 `npm ci` 做可复现安装。

## 配置环境变量

后端通过 `dotenv` 读取其工作目录下的 `.env`。使用根目录聚合脚本时，npm 会把工作目录切换到 `backend/`，因此配置文件应放在 `backend/.env`。

```bash
cp backend/.env.example backend/.env
openssl rand -base64 32    # 将输出填入 TRAVEL_ENCRYPTION_KEY
```

然后编辑 `backend/.env`，填入占位符对应的值：

```dotenv
TRAVEL_ENCRYPTION_KEY=<openssl rand -base64 32 的输出>
DEEPSEEK_API_KEY=<DeepSeek API Key>
AMAP_KEY=<高德 Web 服务 Key>
QWEATHER_KEY=<和风天气 Key>
QWEATHER_HOST_URL=<你的专属 API Host>
ADMIN_USERNAME=<首位管理员用户名>
ADMIN_PASSWORD=<首位管理员密码>
```

`backend/.env` 已被 `backend/.gitignore` 忽略，不要提交真实密钥。

### 环境变量说明

| 变量 | 是否必填 | 默认值 | 说明 |
|---|---|---|---|
| `TRAVEL_ENCRYPTION_KEY` | 是 | 无 | 32 字节 base64 的 AES-256-GCM 密钥。缺失或解码后不是 32 字节时，后端拒绝启动。 |
| `DEEPSEEK_API_KEY` | 实际生成时必填 | 无 | 由 `pi-ai` 的 DeepSeek Provider 从环境变量读取。缺失不会阻止启动，但对话生成会失败。 |
| `DEEPSEEK_MODEL` | 否 | `deepseek-flash` | DeepSeek 模型 id。配置不存在的模型时，创建 Agent 会失败。 |
| `AMAP_KEY` | 使用地图工具时必填 | 空 | 高德 Web 服务 Key，用于景点、酒店、餐厅与交通检索。 |
| `QWEATHER_KEY` | 使用天气工具时必填 | 空 | 和风天气 Key。 |
| `QWEATHER_HOST_URL` | 使用天气工具时必填 | 空 | 和风天气账户专属 API Host，例如 `xxxxxx.re.qweatherapi.com`。为空时天气工具直接报错且不发请求。 |
| `HOST` | 否 | `127.0.0.1` | 后端监听地址。Dockerfile 中覆盖为 `0.0.0.0`。 |
| `PORT` | 否 | `3000` | 后端监听端口。修改后需同步修改 Vite 代理目标。 |
| `DATA_DIR` | 否 | `~/.travel-assistant/data` | 加密数据目录；需可写并持久化。 |
| `ADMIN_USERNAME` | 否 | 空 | 首位管理员用户名。仅在用户仓库为空且与 `ADMIN_PASSWORD` 同时配置时生效。 |
| `ADMIN_PASSWORD` | 否 | 空 | 首位管理员密码。 |
| `LOG_LEVEL` | 否 | `info` | 日志级别：`debug`、`info`、`warn`、`error`。未列入 `.env.example`，建议通过 shell 环境变量设置。 |

## 首次启动与管理员初始化

系统没有自助注册入口，普通账号只能由管理员创建。首位管理员通过环境变量引导：

1. 在首次启动后端前，于 `backend/.env` 配置 `ADMIN_USERNAME` 和 `ADMIN_PASSWORD`。
2. 启动后端。若用户仓库为空且两个变量均已配置、用户名合法，后端会创建一名 `admin` 角色账号，并在日志中输出「已创建首位管理员账号」。
3. 若用户仓库为空但未配置这两个变量（或用户名不合法），后端会输出警告并跳过创建，此时系统没有可登录账号；补齐配置后重启即可创建。

用户名规则为 3–64 位字母 / 数字 / 点 / 下划线 / 连字符。建议管理员密码至少 8 位。

## 手动启动开发环境（调试）

### 方式一：一条命令启动前后端（推荐）

完成依赖安装和环境变量配置后，在项目根目录执行：

```bash
./start.sh
```

脚本会在当前终端同时启动后端和前端，混合显示两个服务的日志。按 `Ctrl+C` 停止两个服务及其子进程；任一服务退出时，脚本会停止另一个服务后退出。脚本只负责启动，不会安装依赖、生成或修改 `.env`。

缺少依赖或配置时，脚本报告缺少项并退出。首次使用请先完成《首次安装》和《配置环境变量》，首次没有管理员账号时还需完成《首次启动与管理员初始化》。脚本依赖项目要求的 Node.js；支持 macOS / Linux，Windows 可使用下方的两个终端启动方式。

也可以在任意目录通过脚本绝对路径启动，例如：

```bash
/path/to/travel-assistant-pi/start.sh
```

`/path/to/travel-assistant-pi` 请替换为实际仓库路径。

### 方式二：在项目根目录使用两个终端

启动顺序：先启动后端，再启动前端。前端先启动也可以，但在后端就绪前请求 `/api` 会失败。

以下命令中的 `/path/to/travel-assistant-pi` 请替换为实际仓库路径；若终端已经在仓库根目录，可省略 `cd`。

终端 1，启动后端：

```bash
cd /path/to/travel-assistant-pi
npm run backend:dev
```

终端 2，启动前端：

```bash
cd /path/to/travel-assistant-pi
npm run frontend:dev
```

### 方式三：分别进入子目录启动

终端 1：

```bash
cd /path/to/travel-assistant-pi/backend
npm run dev
```

终端 2：

```bash
cd /path/to/travel-assistant-pi/frontend
npm run dev
```

### 端口与访问地址

| 服务 | 默认地址 | 说明 |
|---|---|---|
| 后端 API | `http://127.0.0.1:3000/api` | 由 `HOST` / `PORT` 控制；启动日志会打印实际地址。 |
| 前端页面 | `http://localhost:5173` | Vite 默认端口；被占用时会自动选择下一个可用端口。 |
| 前端预览（生产构建） | `http://localhost:4173` | `vite preview` 默认端口，并沿用 `/api` 代理配置。 |

开发模式下，浏览器访问 `http://localhost:5173`，前端对 `/api` 的请求由 Vite 代理到 `http://127.0.0.1:3000`。如果修改了后端 `PORT`，需同步修改 `frontend/vite.config.ts` 中的代理目标。

### 启动是否成功

- 后端成功启动时会输出类似 `旅行助手后端已启动：http://127.0.0.1:3000/api` 的日志。
- 可用以下命令确认服务可达（未登录时返回 401 属正常）：

```bash
curl -i http://127.0.0.1:3000/api/me
```

- 前端启动后，Vite 会输出 `Local: http://localhost:5173/`。

## 生产构建与启动

### 后端

```bash
npm --prefix backend run typecheck   # 类型检查
npm --prefix backend run build       # tsc 编译到 backend/dist
npm --prefix backend run start       # 以 tsx 直接运行 backend/src/index.ts
```

说明：

- `start` 脚本实际执行 `tsx src/index.ts`，读取 TypeScript 源码，不读取 `dist/`。`build` 可用于类型 / 编译检查，但当前启动流程不依赖它。
- 生产环境必须设置 `TRAVEL_ENCRYPTION_KEY`，并持久化 `DATA_DIR`。
- 若通过 `HOST=0.0.0.0` 对外监听，请置于反向代理之后并配置 HTTPS。

### 前端

```bash
npm run frontend:build               # tsc --noEmit + vite build，产物在 frontend/dist
npm --prefix frontend run preview    # 本地预览生产构建，默认 http://localhost:4173
```

`preview` 会沿用 `server.proxy` 配置，把 `/api` 代理到后端。正式部署时，将 `frontend/dist` 交给 Nginx / CDN / 对象存储，并把 `/api` 反向代理到后端；后端本身不托管静态资源。

### Docker（仅后端）

`backend/Dockerfile` 基于 `node:22-alpine`，设置 `HOST=0.0.0.0`、`PORT=3000`，并以 `npm run start` 运行。

```bash
# 首次生成后妥善保存；后续启动必须复用同一密钥，否则既有数据无法解密
export TRAVEL_ENCRYPTION_KEY="$(openssl rand -base64 32)"

docker build -t travel-assistant-backend ./backend
docker run --rm -p 3000:3000 \
  -e TRAVEL_ENCRYPTION_KEY="$TRAVEL_ENCRYPTION_KEY" \
  -e DEEPSEEK_API_KEY="<DeepSeek API Key>" \
  -e AMAP_KEY="<高德 Key>" \
  -e QWEATHER_KEY="<和风天气 Key>" \
  -e QWEATHER_HOST_URL="<专属 API Host>" \
  -v travel-data:/root/.travel-assistant/data \
  travel-assistant-backend
```

容器内默认数据目录为 `/root/.travel-assistant/data`，需挂载卷以持久化。前端仍需单独构建并部署。

## 常用脚本

根目录（`package.json`）：

| 命令 | 作用 |
|---|---|
| `npm run backend:dev` | 进入 `backend/` 执行 `tsx watch src/index.ts` |
| `npm run backend:test` | 后端 Vitest 测试 |
| `npm run backend:typecheck` | 后端 TypeScript 类型检查 |
| `npm run frontend:dev` | 进入 `frontend/` 启动 Vite |
| `npm run frontend:test` | 前端 Vitest 测试 |
| `npm run frontend:build` | 前端类型检查 + 生产构建 |
| `npm run lint` | Biome 检查全仓库 |
| `npm run format` | Biome 格式化并写回文件 |

后端（`backend/package.json`）：

| 命令 | 作用 |
|---|---|
| `npm run dev` | `tsx watch src/index.ts`，监听源码变更 |
| `npm run start` | `tsx src/index.ts`，不监听变更 |
| `npm run build` | `tsc -p tsconfig.json`，输出到 `dist/` |
| `npm run typecheck` | `tsc -p tsconfig.json --noEmit` |
| `npm run test` | `vitest run` |
| `npm run test:watch` | `vitest` 监听模式 |

前端（`frontend/package.json`）：

| 命令 | 作用 |
|---|---|
| `npm run dev` | 启动 Vite 开发服务器 |
| `npm run build` | `tsc --noEmit && vite build` |
| `npm run preview` | 预览生产构建 |
| `npm run test` | `vitest run` |

仓库未提供独立的覆盖率脚本或端到端测试脚本。

## 测试与质量检查

```bash
npm run backend:typecheck
npm run backend:test
npm run frontend:test
npm run frontend:build
npm run lint
```

- 后端测试使用 faux 模型与 mock HTTP，不请求真实的 DeepSeek、高德或和风天气服务。
- `npm run frontend:build` 同时承担前端 TypeScript 类型检查。
- `npm run lint` 使用 Biome 检查整个仓库。当前 `biome.json` 未排除 `frontend/dist`，实际执行会对构建产物及部分既有代码报告诊断；这不影响开发与运行。`npm run format` 会直接改写文件，执行前注意工作区状态。

## 停止服务

- 使用 `./start.sh` 时，在脚本所在终端按 `Ctrl+C` 停止后端和前端。
- 分别启动前后端时，在各自终端按 `Ctrl+C` 停止对应进程。
- 若端口仍被占用，可查看并结束占用进程：

```bash
lsof -nP -iTCP:3000 -sTCP:LISTEN
lsof -nP -iTCP:5173 -sTCP:LISTEN
kill <PID>
```

## 日志与调试

- 后端日志输出到标准输出 / 标准错误，格式为 `[ISO 时间] [级别] [scope] 消息`；`warn` / `error` 写入 stderr。
- 需要更详细日志时，通过 shell 环境变量启动：

```bash
LOG_LEVEL=debug npm run backend:dev
```

- 前端使用 Vite HMR；浏览器开发者工具的 Network 面板可观察 `/api` 请求与 SSE 事件流。
- 后端错误响应统一为 `{ "error": { "code": "...", "message": "..." } }`；401 表示未登录或令牌失效，403 表示权限不足，404 也用于隐藏跨用户资源的存在性。
- 数据目录可用于核对加密落盘情况：

```bash
ls -la ~/.travel-assistant/data
ls -la ~/.travel-assistant/data/conversations
```

典型文件包括：

| 路径 | 内容 |
|---|---|
| `users.enc` | 加密的用户列表（含口令哈希） |
| `index.json` | 行程最小明文索引：内部 id、ownerId、状态、时间戳、天数 |
| `<itinerary-id>.enc` | 单份行程密文 |
| `conversations/index.json` | 会话最小明文索引 |
| `conversations/<id>.enc` | 单个会话密文（消息正文、归属、关联行程） |

### 用 curl 调试登录

```bash
curl -sS -X POST http://127.0.0.1:3000/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"username":"<管理员用户名>","password":"<管理员密码>"}'
```

返回的 `token` 用于后续请求：

```bash
curl -sS http://127.0.0.1:3000/api/me \
  -H "authorization: Bearer <token>"
```

## 常见问题

### 后端启动即报错：缺少 `TRAVEL_ENCRYPTION_KEY`

该变量为强制项，缺失或解码后不是 32 字节时进程会直接退出。使用 `openssl rand -base64 32` 生成并写入 `backend/.env`，确保启动时工作目录为 `backend/`。

### 启动成功但无法登录

系统没有自助注册。确认首次启动时已配置 `ADMIN_USERNAME` / `ADMIN_PASSWORD`，且用户仓库为空；查看后端日志是否出现「已创建首位管理员账号」或相关警告。

### 前端请求 `/api` 失败或返回 404

确认后端已启动并监听 3000 端口；若修改了 `PORT`，同步修改 `frontend/vite.config.ts` 的代理目标。生产部署时确认反向代理把 `/api` 转发到后端。

### 重启后端后需要重新登录

登录令牌保存在后端进程内存中，重启即失效。重新登录即可，已持久化的行程和会话不受影响。

### 天气工具报错：未配置专属主机 / 旧域名 404

自 2026-05 起和风天气要求使用账户专属 API Host。设置 `QWEATHER_HOST_URL`（形如 `xxxxxx.re.qweatherapi.com`），不要使用已退役的 `geoapi` / `api.qweather.com` 默认域名。

### 修改 `TRAVEL_ENCRYPTION_KEY` 后旧数据无法读取

数据以该密钥加密，换钥后既有 `users.enc`、行程与会话密文无法解密。请在首次部署时固定密钥并妥善备份。

### `npm run lint` 报出大量诊断

当前 Biome 配置未忽略 `frontend/dist`，且仓库中存在既有格式 / 导入顺序问题。该命令不影响开发服务器和构建；如需清理，先确认 `npm run format` 的改动范围。

## 安全注意事项

- 不要提交 `backend/.env`、真实 API Key 或加密密钥；仓库已通过 `.gitignore` 忽略 `.env`。
- `TRAVEL_ENCRYPTION_KEY` 丢失后数据不可恢复；生产与开发应使用不同密钥，并单独备份。
- 用户、行程、会话均加密落盘；`index.json` 仅保留最小非敏感索引，但仍应限制数据目录的文件系统权限。
- 密码使用 scrypt + 随机盐哈希；登录令牌为不透明随机值，默认 30 天有效，登出、改密、重置密码或角色变更会吊销相关令牌。
- 前端将令牌保存在 `localStorage`（键名 `travel-assistant-token`）。生产环境应使用 HTTPS、限制第三方脚本并配置合适的 CSP。
- 后端默认仅监听 `127.0.0.1`，且未内置 CORS。对外部署时应通过反向代理统一同源、启用 TLS，并限制管理接口的访问范围。
- 删除行程不可恢复；导出接口会返回完整行程 JSON，请按敏感数据处理。
- 日志设计为不记录明文隐私，但调用方仍需避免在新增日志中输出行程正文、用户名或密钥。

## 相关文档

- `docs/deploy.md`：部署与容器化说明。
- `specs/001-travel-assistant-agent/`：行程生成、工具与数据模型设计。
- `specs/003-user-accounts/`：账号、权限与会话隔离。
- `specs/004-multi-page-navigation/`：多页面导航、侧边栏与交互契约。
