# Quickstart：本地运行与验证

## 前置条件

- Node.js >= 22.19
- 环境变量（后端 `.env`，参考 `backend/.env.example`）：

| 变量 | 说明 |
|------|------|
| `DEEPSEEK_API_KEY` | DeepSeek 密钥 |
| `AMAP_KEY` | 高德 Web 服务密钥 |
| `QWEATHER_KEY` | 和风天气密钥 |
| `TRAVEL_ENCRYPTION_KEY` | 32 字节 base64；生成：`openssl rand -base64 32` |

## 安装

```bash
cd backend && npm install
cp .env.example .env   # 填入上述 key

cd ../frontend && npm install
```

## 运行

```bash
cd backend && npm run dev      # Express + 内嵌 Pi Agent，默认 http://localhost:3000
cd frontend && npm run dev     # Vite，默认 http://localhost:5173
```

## 端到端验证（对应 spec 验收场景）

1. 浏览器打开 `http://localhost:5173`，输入「去北京玩 3 天，预算 3000 元」。
   - 预期：流式返回一份覆盖景点/酒店/交通/餐饮四类的行程，天数=3，当地总费用在预算 ±10% 内或显式说明；SSE 出现 `itinerary` 事件。
2. 追加「把第二天的酒店换成更便宜、离地铁近的」。
   - 预期：30s 内返回更新后的行程，改动点符合反馈、其余不变。
3. 重启后端后，从历史行程列表进入继续调整。
   - 预期：行程可解密载入并继续（验证加密落盘 + 跨会话 FR-010）。
4. 用非法 key（或断网）再次请求。
   - 预期：返回明确、可理解的失败提示，而非无限等待（验证超时 + 重试 FR-009）。
5. 检查数据目录（`~/.travel-assistant/data/`）与日志。
   - 预期：行程为密文文件；索引不含目的地/位置等明文；日志无明文隐私。

## 测试

```bash
cd backend && npm test      # Vitest：加解密往返、重试/退避、工具参数、失败路径
cd frontend && npm test
```