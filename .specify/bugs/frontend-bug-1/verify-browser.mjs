// 浏览器端复现验证（symptom 2：行程卡片生命周期）。
// 用 Playwright + 静态服务器跑构建后的前端，并 route 拦截 /api 以脚本化 SSE，
// 验证：生成→卡片出现；反馈→卡片更新；澄清（done 携带 itineraryId:null）→卡片消失。
// 此脚本只读 frontend/dist，不修改任何源码。
import { chromium } from "@playwright/test";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, "../../../frontend/dist");
const PORT = 5199;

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

const ITIN_V1 = {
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

const ITIN_V2 = {
  ...ITIN_V1,
  items: [
    { id: "c", day: 1, type: "hotel", name: "更便宜地铁酒店", timeSlot: "第 1 晚", location: "国贸", cost: 320, status: "proposed" },
  ],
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
      const body = req.postDataJSON?.() ?? {};
      const text = String(body.text ?? "");
      let events;
      if (text.includes("北京")) {
        events = [
          ["token", { delta: "已为您规划行程" }],
          ["itinerary", { itinerary: ITIN_V1 }],
          ["done", { itineraryId: "i1" }],
        ];
      } else if (text.includes("换成")) {
        events = [
          ["token", { delta: "已更新酒店" }],
          ["itinerary", { itinerary: ITIN_V2 }],
          ["done", { itineraryId: "i1" }],
        ];
      } else {
        events = [
          ["token", { delta: "请问您的预算是多少？" }],
          ["done", { itineraryId: null }],
        ];
      }
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: sse(events),
      });
      return;
    }

    await route.continue();
  });

  await page.goto(`http://localhost:${PORT}/`, { waitUntil: "networkidle" });

  const input = page.getByLabel("旅行需求");
  const send = page.getByRole("button", { name: "发送" });

  // 1) 生成 → 卡片出现，且不含协议围栏（mock 的 token 本就不含围栏；真实围栏剥离由后端集成测试覆盖）。
  await input.fill("去北京玩3天");
  await send.click();
  await page.getByText("故宫").waitFor({ timeout: 5000 });
  check("生成后行程卡片出现（含「故宫」）", await page.getByText("故宫").isVisible());

  // 2) 反馈 → 卡片更新为该反馈的结果（酒店替换），旧内容不再出现。
  await input.fill("把酒店换成更便宜、离地铁近的");
  await send.click();
  await page.getByText("更便宜地铁酒店").waitFor({ timeout: 5000 });
  check("反馈后卡片更新为新酒店", await page.getByText("更便宜地铁酒店").isVisible());
  check("反馈后旧酒店项不再出现", (await page.getByText("示例酒店").count()) === 0);

  // 3) 澄清轮（done 携带 itineraryId:null）→ 卡片消失。
  await input.fill("帮我确认一下预算");
  await send.click();
  await page.getByText("请问您的预算是多少？").waitFor({ timeout: 5000 });
  await page.waitForFunction(
    () => !document.body.innerText.includes("行程 · 北京"),
    null,
    { timeout: 5000 },
  );
  check("澄清后行程卡片消失", true);
} finally {
  await browser?.close().catch(() => {});
  if (server) await new Promise((resolve) => server.close(resolve));
}

const failed = checks.filter(([, ok]) => !ok).length;
console.log(`\nRESULT: ${checks.length} checks, ${failed} failed`);
if (failed > 0) process.exit(1);