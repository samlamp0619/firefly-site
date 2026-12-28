#!/usr/bin/env node
/**
 * 只提供游戏静态资源的本地预览服务器，不启动网站后台 API。
 *
 * 用法：
 *   node tools/game-server.mjs
 *   node tools/game-server.mjs --port 4173
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argPort = process.argv.find((value, index) => process.argv[index - 1] === "--port");
const PORT = Number(argPort || process.env.GAME_PORT) || 4173;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function safeFile(url) {
  const pathname = decodeURIComponent(url.split("?")[0]);
  const relative = pathname === "/" ? "game.html" : pathname.replace(/^\/+/, "");
  const file = path.resolve(ROOT, relative);
  return file.toLowerCase().startsWith(ROOT.toLowerCase() + path.sep) ? file : null;
}

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD" });
    return res.end();
  }
  const file = safeFile(req.url || "/");
  if (!file) {
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }
  fs.stat(file, (error, stat) => {
    if (error || !stat.isFile()) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      return res.end("404: " + (req.url || "/"));
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      "content-type": MIME[ext] || "application/octet-stream",
      "cache-control": "no-store",
      "cross-origin-resource-policy": "same-origin",
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`夜航酒馆 Beta 本地预览：http://127.0.0.1:${PORT}/game.html`);
  console.log("按 Ctrl+C 停止。此服务器不会启动后台 API。");
});
