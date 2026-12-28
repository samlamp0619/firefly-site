/**
 * 我的发布：GET /api/my-posts
 *
 * 把自己发过的帖子全列出来，包括还在审核中的和已经被拦下的 ——
 * 后者别人看不到，但作者自己得能看见，否则会以为「我发的帖子丢了」。
 *
 * 不分页：个人站点量级下，一个人发几十条已经算多了，
 * 一次全给出去比再写一套游标逻辑划算。
 */
import { getStore } from "@edgeone/pages-blob";
import { reviewStateOf } from "./community-posts.js";

const STORE = "community";

const enc = new TextEncoder();

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function b64urlDecode(str) {
  const s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function readCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

let SECRET_CACHE = null;
async function getSecret() {
  if (SECRET_CACHE) return SECRET_CACHE;
  for (let i = 0; i < 2; i++) {
    try {
      const cur = await getStore("users").get("meta/secret.json", { type: "json", consistency: "strong" });
      if (cur && cur.secret) { SECRET_CACHE = cur.secret; return SECRET_CACHE; }
    } catch { /* 再试一次 */ }
  }
  return null;
}

async function session(request) {
  const token = readCookie(request, "dsh_session");
  if (!token || token.indexOf(".") < 0) return null;
  const dot = token.indexOf(".");
  const body = token.slice(0, dot);
  const secret = await getSecret();
  if (!secret) return null;
  try {
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("HMAC", key, b64urlDecode(token.slice(dot + 1)), enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
    if (!p || !p.uid || !p.exp || Date.now() > p.exp) return null;
    return p;
  } catch {
    return null;
  }
}

export async function onRequestGet(context) {
  const me = await session(context.request);
  if (!me) return json({ ok: false, error: "先登录一下" }, 401);

  const store = getStore(STORE);
  const r = await store.list({ prefix: "posts/", consistency: "strong" });
  const keys = r.blobs.map(b => b.key).filter(k => /^posts\/\d+-[a-z0-9]+\.json$/.test(k));

  const all = (await Promise.all(
    keys.map(k => store.get(k, { type: "json", consistency: "strong" }).catch(() => null))
  )).filter(Boolean);

  const mine = all.filter(p => p.regId === me.uid);

  const items = await Promise.all(mine.map(async p => {
    let likeCount = 0;
    try {
      const lk = await store.list({ prefix: "likes/" + p.id + "/", consistency: "strong" });
      likeCount = lk.blobs.length;
    } catch { /* 读不到就当 0 */ }

    return {
      id: p.id,
      ts: p.ts,
      body: p.body,
      images: Array.isArray(p.images) ? p.images.filter(u => typeof u === "string").slice(0, 4) : [],
      likeCount,
      commentCount: Number(p.commentCount) || 0,
      status: reviewStateOf(p),
      reviewReason: p.reviewReason || "",
    };
  }));

  items.sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0));

  return json({ ok: true, total: items.length, posts: items });
}

export async function onRequestPost() {
  return json({ ok: false, error: "请用 GET" }, 405);
}
