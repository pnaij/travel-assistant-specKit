// 浏览器端复现验证（bug frontend-bug-2：单一输入源）。
// 用 Playwright + 静态服务器跑构建后的前端，并 route 拦截 /api 以脚本化 SSE，
// 验证：行程卡片出现后，页面「有且仅有一个」文本输入框与一个提交按钮（不再有卡片内嵌「调整」框）。
// 此脚本只读 frontend/dist，不修改任何源码。
import { chromium } from "@playwright/test";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, "../../../frontend/dist");
const PORT = 5201;

function contentType(filePath) {
  const ext = path.extname(filePath);
  if (ext === ".html") return "text/html";
  if (ext === ".css") return "text/css";
  if (ext === ".js") return "application/javascript";
  if (ext === ".svg") return "image/svg+xml";
  return "application/octet-stream";
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, `http://localhost:${PORT}`);
        const rel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
        const filePath = path.resolve(DIST, rel);
        if (!filePath.startsWith(DIST)) throw new Error("outside dist");
        const data = await readFile(filePath);
        res.writeHead(200, { "content-type": contentType(filePath) });
        res.end(data);
      } catch {
        const data = await readFile(path.join(DIST, "index.html"));
        res.writeHead(200, { "content-type": "text/html" });
        res.end(data);
      }
    });
    server.listen(PORT, () => resolve(server));
  });
}

const ITIN = {
  id: "i1",
  destination: "北京",
  days: 2,
  budget: { amount: 3000, currency: "CNY", scope: "local" },
  intercityTransport: null,
  status: "draft",
  items: [
    { id: "a", day: 1, type: "attraction", name: "故宫", timeSlot: "上午", location: "东城区", cost: 60, status: "proposed" },
    { id: "b", day: 1, type: "hotel", name: "示例酒店", timeSlot: "第 1 晚", location: "朝阳区", cost: 400, status: "proposed" },
  ],
  createdAt: "2026-12-03T10:00:00.000Z",
  updatedAt: "2026-12-03T10:00:00.000Z",
};

function sse(events) {
  return events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n`).join("\n") + "\n";
}

const checks = [];
function check(name, cond) {
  checks.push([name, Boolean(cond)]);
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}`);
}

let server;
let browser;
try {
  server = await startStaticServer();
  browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();

    if (url.endsWith("/api/conversations") && method === "POST") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ conversationId: "c1" }),
      });
      return;
    }

    if (/\/api\/conversations\/[^/]+\/messages$/.test(url) && method === "POST") {
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: sse([
          ["token", { delta: "已为您规划行程" }],
          ["itinerary", { itinerary: ITIN }],
          ["done", { itineraryId: "i1" }],
        ]),
      });
      return;
    }

    await route.continue();
  });

  await page.goto(`http://localhost:${PORT}/`, { waitUntil: "networkidle" });

  // 生成行程。
  await page.getByLabel("旅行需求").fill("去北京玩3天");
  await page.getByRole("button", { name: "发送" }).click();
  await page.getByText("故宫").waitFor({ timeout: 5000 });

  const textInputs = await page.locator('input[type="text"], input:not([type])').count();
  const submitButtons = await page.locator('button[type="submit"]').count();
  const feedbackAria = await page.locator('[aria-label="行程反馈"]').count();
  const adjustBtn = await page.getByRole("button", { name: "调整", exact: true }).count();

  check("行程卡片出现后页面仅 1 个文本输入框", textInputs === 1);
  check("页面仅 1 个提交按钮", submitButtons === 1);
  check("无卡片内嵌『行程反馈』输入框", feedbackAria === 0);
  check("无『调整』按钮", adjustBtn === 0);

  // 占位文案应切为「继续调整行程…」（引导使用唯一输入框）。
  const placeholder = await page.getByLabel("旅行需求").getAttribute("placeholder");
  check("唯一输入框占位文案为『继续调整行程』", placeholder?.startsWith("继续调整行程"));
  console.log(`placeholder = ${placeholder}`);
} finally {
  await browser?.close().catch(() => {});
  if (server) await new Promise((resolve) => server.close(resolve));
}

const failed = checks.filter(([, ok]) => !ok).length;
console.log(`\nRESULT: ${checks.length} checks, ${failed} failed`);
if (failed > 0) process.exit(1);
