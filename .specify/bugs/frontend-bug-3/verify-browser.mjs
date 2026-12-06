// Playwright 端到端验证 frontend-bug-3：
// 1. Markdown 渲染：assistant 的 **bold / - 列表 / `code` 都以 <strong>/<ul><li>/<code> 呈现，源字面量隐藏
// 2. ItineraryView 折叠：点击「收起行程」表格消失；「展开行程」表格再现
// 3. 删除：点击「删除行程」→「确认删除」生效（清前端 + 调用后端 DELETE）
// 本脚本只读 frontend/dist，不修改源码。
import { chromium } from "@playwright/test";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, "../../../frontend/dist");
const PORT = 5202;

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
  id: "bug-frontend-3",
  destination: "北京",
  days: 2,
  budget: { amount: 2000, currency: "CNY", scope: "local" },
  intercityTransport: null,
  status: "draft",
  items: [
    { id: "a", day: 1, type: "attraction", name: "故宫", timeSlot: "上午", location: "东城区", cost: 60, status: "proposed" },
    { id: "b", day: 1, type: "hotel", name: "示例酒店", timeSlot: "第 1 晚", location: "朝阳区", cost: 400, status: "proposed" },
    { id: "c", day: 1, type: "dining", name: "全聚德", timeSlot: "晚上", location: "东城区", cost: 200, status: "proposed" },
    { id: "d", day: 1, type: "transport", name: "地铁", timeSlot: "全天", location: "北京", cost: 30, status: "proposed" },
  ],
  createdAt: "2026-12-06T00:00:00.000Z",
  updatedAt: "2026-12-06T00:00:00.000Z",
};

function sse(events) {
  return events.map(([ev, data]) => `event: ${ev}\ndata: ${JSON.stringify(data)}\n`).join("\n") + "\n";
}

const MARKDOWN_REPLY = [
  "# 周末北京行程\n\n",
  "**假设**：未指定出发地，所以 `intercityTransport` 为 null。\n\n",
  "- 第 1 天：故宫\n",
  "- 第 2 天：长城\n",
].join("");

const checks = [];
function check(name, cond) {
  checks.push([name, Boolean(cond)]);
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}`);
}

let server, browser;
const deleteCalls = [];
try {
  server = await startStaticServer();
  browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    if (url.endsWith("/api/conversations") && method === "POST") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ conversationId: "c1" }) });
      return;
    }
    if (/\/api\/conversations\/[^/]+\/messages$/.test(url) && method === "POST") {
      // assistant 的 token 含粗体/代码/列表（故意去掉协议围栏，避免解析出来）；
      // 真实后端围栏会被 filter 过滤，这部分对应 frontend-bug-1 修复。
      await route.fulfill({
        status: 200, contentType: "text/event-stream",
        body: sse([
          ["token", { delta: MARKDOWN_REPLY }],
          ["itinerary", { itinerary: ITIN }],
          ["done", { itineraryId: ITIN.id }],
        ]),
      });
      return;
    }
    if (/\/api\/itineraries\/[\w-]+$/.test(url) && method === "DELETE") {
      deleteCalls.push(url);
      await route.fulfill({ status: 204, body: "" });
      return;
    }
    await route.continue();
  });

  await page.goto(`http://localhost:${PORT}/`, { waitUntil: "networkidle" });
  await page.getByLabel("旅行需求").fill("去北京玩3天预算2000");
  await page.getByRole("button", { name: "发送" }).click();
  await page.locator(".itinerary").waitFor({ timeout: 7000 });

  // ===== Markdown 渲染断言 =====
  // 0) 等 MessageBody markdown 容器就绪（<strong>假设</strong>）
  await page.waitForSelector(".markdown-body strong", { timeout: 4000 });
  const assistantText = await page.locator(".markdown-body").first().innerText();
  check("assistant 文本不再含字面「**」星号", !assistantText.includes("**"));
  check("assistant 文本不再含字面 `- `列表源码开头", !assistantText.split("\n").some(l => /^-\s+/.test(l)));
  // 1) <strong> 元素真实渲染（react-markdown 由 `**bold**` 创建 <strong>）
  const strongCount = await page.locator(".markdown-body strong").count();
  check("markdown `<strong>` 元素已生成", strongCount >= 1);
  // 2) inline code 元素渲染（`intercityTransport`）
  const codeEls = await page.locator(".markdown-body code");
  const codeTexts = await codeEls.allInnerTexts();
  check("markdown `<code>intercityTransport</code>` 已渲染", codeTexts.includes("intercityTransport"));
  // 3) inline html 标题渲染
  const headings_count = await page.locator(".markdown-body h1, .markdown-body h2").count();
  check("markdown 标题元素已生成", headings_count >= 1);
  // 4) markdown 列表渲染
  const listItems = await page.locator(".markdown-body li").allInnerTexts();
  check("markdown `<ul><li>` 列表已渲染",
    listItems.some(t => t.includes("故宫")) && listItems.some(t => t.includes("长城")));

  // ===== ItineraryView 折叠断言 =====
  const tablesBefore = await page.locator(".itinerary table").count();
  check("折叠前有表格", tablesBefore >= 1);
  await page.getByRole("button", { name: "收起行程" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".itinerary table").length === 0, null, { timeout: 4000 });
  check("点击「收起行程」后表格隐藏", (await page.locator(".itinerary table").count()) === 0);
  const expandBtn = page.getByRole("button", { name: "展开行程" });
  check("按钮切换为「展开行程」", await expandBtn.isVisible());
  check("aria-expanded=false", (await expandBtn.getAttribute("aria-expanded")) === "false");
  const titleStill = await page.locator(".itinerary-title").innerText();
  check("折叠后标题「行程 · 北京（2 天）」仍显示", titleStill.includes("北京"));
  // 再展开
  await expandBtn.click();
  await page.waitForFunction(() => document.querySelectorAll(".itinerary table").length > 0, null, { timeout: 4000 });
  check("点击「展开行程」后表格再现", (await page.locator(".itinerary table").count()) > 0);

  // ===== 删除断言 =====
  await page.getByRole("button", { name: "删除行程" }).click();
  await page.getByRole("button", { name: "确认删除" }).click();
  await page.waitForFunction(() => !document.querySelector(".itinerary"), null, { timeout: 4000 });
  check("删除后行程卡片消失", (await page.locator(".itinerary").count()) === 0);
  check("后端 DELETE 被调用一次，路径正确", deleteCalls.length === 1 && deleteCalls[0].endsWith(`/api/itineraries/${ITIN.id}`));
} finally {
  await browser?.close().catch(() => {});
  if (server) await new Promise((r) => server.close(r));
}

const failed = checks.filter(([, ok]) => !ok).length;
console.log(`\nRESULT: ${checks.length} checks, ${failed} failed`);
if (failed > 0) process.exit(1);
