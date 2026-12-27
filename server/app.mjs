/**
 * 站点后端：把 edge-functions/api/ 下那批接口原样跑在 Node 上
 * ============================================================
 * 那 19 个文件的业务逻辑一行都不用改。它们只依赖两样东西：
 *
 *   1. 导出一个 onRequestGet / onRequestPost / onRequestDelete(context)
 *   2. context.request 是标准的 Request，返回值是标准的 Response
 *
 * 所以这里只做三件事：
 *   · 把 Node 的 req 包成标准 Request
 *   · 调对应的 onRequestXxx
 *   · 把 Response 写回 res
 *
 * @edgeone/pages-blob 那个 import 由 loader.mjs 拦截，指向 store.js（SQLite）。
 *
 * 启动：
 *   node --experimental-sqlite --no-warnings server/app.mjs
 * ============================================================
 */
import { createServer } from "node:http";
import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { register } from "node:module";
import { startSchedule } from "./chat-schedule.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const API_DIR = join(HERE, "..", "edge-functions", "api");
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "127.0.0.1";

/* 允许跨域的前端来源。生产只有 samlamp.top，本地加两个方便调试 */
const ALLOWED_ORIGINS = new Set([
  "https://samlamp.top",
  "https://www.samlamp.top",
  "http://127.0.0.1:9040",
  "http://localhost:9040",
]);

/* ---------- 加载路由 ---------- */

const routes = new Map();   // "/api/auth-me" -> { GET?, POST?, DELETE? }

async function loadRoutes() {
  const files = await readdir(API_DIR);
  for (const f of files) {
    if (!f.endsWith(".js")) continue;
    const name = f.slice(0, -3);
    const url = pathToFileURL(join(API_DIR, f)).href;
    try {
      const mod = await import(url);
      routes.set("/api/" + name, {
        GET: mod.onRequestGet,
        POST: mod.onRequestPost,
        DELETE: mod.onRequestDelete,
        PUT: mod.onRequestPut,
        /* 有的接口（比如 count.js）只导出 onRequest，不区分方法 */
        ANY: mod.onRequest,
      });
    } catch (e) {
      console.error(`[路由加载失败] ${f}:`, e.message);
    }
  }
  console.log(`已加载 ${routes.size} 个接口：`);
  console.log("  " + [...routes.keys()].sort().join("\n  "));
}

/* ---------- 请求体 ---------- */

/* 12MB 是这么算出来的：
 *   附件上限 8MB（upload.js 里卡的）→ base64 后约 10.7MB → 留点余量。
 * 以前这里写死 2MB，结果传任何像样的图片都被这层挡在门外，
 * 连 upload.js 都进不去。单进程并发低，12MB 的缓冲可以接受。 */
const MAX_BODY = 12 * 1024 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", c => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error("请求体太大"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/* ---------- CORS ---------- */

function applyCors(req, res) {
  const origin = req.headers.origin || "";
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

/* ---------- 主流程 ---------- */

async function handle(req, res) {
  const started = Date.now();
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;

  applyCors(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }

  /* 健康检查：不需要经过业务代码，用来确认服务活着 */
  if (path === "/api/health") {
    const body = JSON.stringify({
      ok: true,
      uptime: Math.round(process.uptime()),
      node: process.version,
      now: new Date().toISOString(),
    });
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(body);
    return;
  }

  const handler = routes.get(path);
  /* 优先用精确方法，没有再落到 onRequest 兜底 */
  const fn = handler && (handler[req.method] || handler.ANY);
  if (!fn) {
    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: false, error: "接口不存在", path, method: req.method }));
    return;
  }

  try {
    const bodyBuf = req.method === "GET" || req.method === "HEAD" ? null : await readBody(req);

    /* 把 Node 的 req 包成标准 Request，业务代码只认这个 */
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (Array.isArray(v)) v.forEach(x => headers.append(k, x));
      else if (v != null) headers.set(k, v);
    }

    const request = new Request(url.href, {
      method: req.method,
      headers,
      body: bodyBuf && bodyBuf.length ? bodyBuf : undefined,
    });

    const response = await fn({
      request,
      env: process.env,
      params: {},
    });

    if (!(response instanceof Response)) {
      throw new Error("接口没有返回 Response");
    }

    const outHeaders = {};
    response.headers.forEach((v, k) => {
      /* Set-Cookie 可能有多条，forEach 会拼在一起，单独处理 */
      if (k.toLowerCase() !== "set-cookie") outHeaders[k] = v;
    });
    const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    if (cookies.length) outHeaders["Set-Cookie"] = cookies;

    const text = await response.text();
    res.writeHead(response.status, outHeaders);
    res.end(text);

    console.log(`  ${req.method} ${path} ${response.status} ${Date.now() - started}ms`);
  } catch (e) {
    const msg = String((e && e.message) || e);

    /* 请求体超限不该报 500：这是用户传了个大文件，不是服务器坏了。
       返回 413 + 一句人话，前端才能给对提示。 */
    if (msg === "请求体太大") {
      console.log(`  ${req.method} ${path} 413 请求体超限`);
      res.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: "这个文件太大了，换个小的试试" }));
      return;
    }

    console.error(`  ${req.method} ${path} 500 —`, e && e.stack ? e.stack.split("\n")[0] : e);
    res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: false, error: "服务器内部错误" }));
  }
}

/* ---------- 启动 ---------- */

/* 让 edge-functions 里的 @edgeone/pages-blob 解析到 SQLite 实现 */
register("./resolve-hook.mjs", import.meta.url);

await loadRoutes();
startSchedule();

createServer((req, res) => {
  handle(req, res).catch(e => {
    console.error("未捕获错误:", e);
    try { res.writeHead(500).end(); } catch { /* 已经发过了 */ }
  });
}).listen(PORT, HOST, () => {
  console.log(`\n萨姆萤光灯后端已启动  http://${HOST}:${PORT}`);
  console.log(`健康检查              http://${HOST}:${PORT}/api/health\n`);
});

process.on("SIGTERM", () => { console.log("收到 SIGTERM，退出"); process.exit(0); });
process.on("SIGINT", () => { console.log("收到 SIGINT，退出"); process.exit(0); });
