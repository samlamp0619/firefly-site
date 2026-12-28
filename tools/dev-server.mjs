#!/usr/bin/env node
/**
 * 本地预览服务器：静态站 + /api 转到后端，一条命令起全站。
 * ============================================================
 * 用法（在仓库根目录）：
 *   node tools/dev-server.mjs
 *
 * 默认地址：
 *   站点      http://127.0.0.1:9040/
 *   管理后台  http://127.0.0.1:9040/p-dsfdt3i28u.html
 *   对话页    http://127.0.0.1:9040/chat.html
 *
 * 它会顺手拉起后端 server/app.mjs（端口 3000），
 * 数据库默认写到 .dev-data/dev.db，可用 SAMLAMP_DB 覆盖。
 * 不想自动拉后端就设 NO_BACKEND=1，自己另开一个 3000。
 * ============================================================
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const WEB_PORT = Number(process.env.WEB_PORT) || 9040;
const API_PORT = Number(process.env.API_PORT) || 3000;
const UPLOADS_ROOT = path.resolve(process.env.SAMLAMP_UPLOADS || path.join(ROOT, ".dev-data", "uploads"));

let backend = null;
if (process.env.NO_BACKEND !== "1") {
  const dbPath = process.env.SAMLAMP_DB || path.join(ROOT, ".dev-data", "dev.db");
  backend = spawn(
    process.execPath,
    ["--experimental-sqlite", "--no-warnings", path.join(ROOT, "server", "app.mjs")],
    {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...process.env, PORT: String(API_PORT), SAMLAMP_DB: dbPath, SAMLAMP_UPLOADS: UPLOADS_ROOT },
    }
  );
  backend.on("exit", code => {
    if (code && code !== 0) console.error("[dev] 后端退出，code=" + code);
  });
}

function shutdown() {
  try { if (backend) backend.kill(); } catch { /* 已经没了 */ }
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("exit", () => { try { if (backend) backend.kill(); } catch { /* 忽略 */ } });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function proxyApi(req, res) {
  const p = http.request({
    host: "127.0.0.1",
    port: API_PORT,
    path: req.url,
    method: req.method,
    headers: req.headers,
  }, r => {
    res.writeHead(r.statusCode || 500, r.headers);
    r.pipe(res);
  });
  p.on("error", e => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
    res.end("后端没起来（" + e.message + "），看终端里 app.mjs 的输出");
  });
  req.pipe(p);
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) return proxyApi(req, res);

  let urlPath = decodeURIComponent(req.url.split("?")[0]);
  let baseRoot = ROOT;
  if (urlPath.startsWith("/uploads/")) {
    baseRoot = UPLOADS_ROOT;
    urlPath = urlPath.slice("/uploads".length);
  } else if (urlPath === "/") {
    urlPath = "/index.html";
  }

  const candidates = [urlPath, urlPath + ".html", path.join(urlPath, "index.html")];
  let hit = null;
  for (const rel of candidates) {
    const abs = path.resolve(path.join(baseRoot, rel));
    if (!abs.toLowerCase().startsWith(baseRoot.toLowerCase())) continue;
    try {
      if (fs.statSync(abs).isFile()) { hit = abs; break; }
    } catch { /* 试下一个 */ }
  }
  if (!hit) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    return res.end("404: " + urlPath);
  }

  const ext = path.extname(hit).toLowerCase();
  res.writeHead(200, {
    "content-type": MIME[ext] || "application/octet-stream",
    "cache-control": "no-store",
  });
  fs.createReadStream(hit).pipe(res);
});

server.listen(WEB_PORT, "127.0.0.1", () => {
  console.log("");
  console.log("本地预览已启动");
  console.log("  站点      http://127.0.0.1:" + WEB_PORT + "/");
  console.log("  管理后台  http://127.0.0.1:" + WEB_PORT + "/p-dsfdt3i28u.html");
  console.log("  对话页    http://127.0.0.1:" + WEB_PORT + "/chat.html");
  console.log("  API       http://127.0.0.1:" + API_PORT + "/api/health");
  console.log("");
});
