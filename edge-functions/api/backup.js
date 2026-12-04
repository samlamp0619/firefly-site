/**
 * 全量备份导出：GET /api/backup?token=<管理员 token>
 * ============================================================
 * 迁移期临时接口。把 5 个 store 里的每一条原文都吐出来，
 * 供本地拷进自建服务器的 SQLite。
 *
 * 只认管理员 token，没有 token 一律 401。
 * 迁移完成后这个文件会删掉。
 * ============================================================
 */
import { getStore } from "@edgeone/pages-blob";

const TOKEN_SHA256 = "dff03f44f4ce6b75c28bad292ce98ffafea8dfd95a951140e10dea8a1e10c67b";
const enc = new TextEncoder();

const STORES = ["users", "community", "chat", "submissions", "exam"];

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const token = url.searchParams.get("token") || "";
  if (!token || (await sha256Hex(token)) !== TOKEN_SHA256) {
    return json({ ok: false, error: "令牌不对" }, 401);
  }

  const only = url.searchParams.get("store");
  const out = { ok: true, at: new Date().toISOString(), stores: {} };

  for (const name of STORES) {
    if (only && only !== name) continue;

    const store = getStore(name);
    const keys = new Set();
    const errors = [];

    /* 命名空间前缀两套都试一下：有的环境 list("") 就是全量，有的要求带 store 名 */
    for (const prefix of ["", name + "/"]) {
      try {
        const r = await store.list({ prefix, consistency: "strong" });
        for (const b of r.blobs) keys.add(b.key);
        if (r.blobs.length) break;
      } catch (e) {
        errors.push(prefix + " → " + String(e && e.message ? e.message : e).slice(0, 120));
      }
    }

    const items = [];
    for (const key of [...keys].sort()) {
      try {
        const v = await store.get(key, { type: "text", consistency: "strong" });
        items.push({ key, value: v });
      } catch (e) {
        items.push({ key, error: String(e && e.message ? e.message : e).slice(0, 120) });
      }
    }

    out.stores[name] = { count: keys.size, errors, items };
  }

  return json(out);
}

export async function onRequestPost() {
  return json({ ok: false, error: "请用 GET" }, 405);
}
