/**
 * 消息通知：/api/notices
 *
 *   GET                 我的通知（最新 50 条）+ 未读数
 *   POST { all: true }  全部标记已读
 *
 * 键：notices/<regId>/<ts>-c-<id>.json     别人评论了我的帖子
 *     notices/<regId>/<ts>-l-<from>-<id>.json   别人赞了我的帖子
 *
 * 点赞通知同一人同一帖会攒好几条（每次点赞都写一条，取消时全删），
 * 读的时候按 from + postId 去重，只留最新那条。
 */
import { getStore } from "@edgeone/pages-blob";

const STORE = "community";
const AUTH_STORE = "users";
const MAX_ITEMS = 50;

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
      const cur = await getStore(AUTH_STORE).get("meta/secret.json", { type: "json", consistency: "strong" });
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

/* 通知里要显示发送者的头像和认证，同一个作者一页里只查一次 */
const META_CACHE = new Map();
async function authorMeta(regId) {
  if (!regId) return { avatar: "", verified: false };
  if (META_CACHE.has(regId)) return META_CACHE.get(regId);
  let meta = { avatar: "", verified: false };
  try {
    const u = await getStore(AUTH_STORE).get("users/" + regId + ".json", { type: "json", consistency: "strong" });
    if (u) meta = { avatar: u.avatar || "", verified: !!u.verified };
  } catch { /* 读不到就用默认 */ }
  META_CACHE.set(regId, meta);
  return meta;
}

async function listNotices(store, uid) {
  const prefix = "notices/" + uid + "/";
  const r = await store.list({ prefix, consistency: "strong" });
  const keys = r.blobs.map(b => b.key).filter(k => k.endsWith(".json"));

  const all = (await Promise.all(
    keys.map(k => store.get(k, { type: "json", consistency: "strong" }).catch(() => null))
  )).filter(Boolean);

  /* 点赞按 from + postId 去重，只留最新一条 */
  const seenLike = new Set();
  const dedup = all
    .slice()
    .sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0))
    .filter(x => {
      if (x.kind !== "like") return true;
      const sig = String(x.fromRegId || "") + "|" + String(x.postId || "");
      if (seenLike.has(sig)) return false;
      seenLike.add(sig);
      return true;
    });

  const unread = dedup.filter(x => !x.read).length;
  const page = dedup.slice(0, MAX_ITEMS);

  const items = await Promise.all(page.map(async x => {
    const meta = await authorMeta(x.fromRegId);
    return {
      id: x.id,
      ts: x.ts,
      kind: x.kind,
      postId: x.postId,
      postBody: x.postBody || "",
      fromName: x.fromName || "匿名",
      fromSid: x.fromSid || "",
      avatar: meta.avatar,
      verified: meta.verified,
      body: x.body || "",
      read: !!x.read,
    };
  }));

  return { unread, total: dedup.length, items };
}

export async function onRequestGet(context) {
  const me = await session(context.request);
  if (!me) return json({ ok: true, loggedIn: false, unread: 0, total: 0, items: [] });

  const store = getStore(STORE);
  const data = await listNotices(store, me.uid);
  return json(Object.assign({ ok: true, loggedIn: true }, data));
}

export async function onRequestPost(context) {
  const me = await session(context.request);
  if (!me) return json({ ok: false, error: "先登录一下" }, 401);

  let body = {};
  try { body = await context.request.json(); } catch { /* 空 body 也当「全部已读」 */ }

  const store = getStore(STORE);
  const prefix = "notices/" + me.uid + "/";
  const r = await store.list({ prefix, consistency: "strong" });
  const keys = r.blobs.map(b => b.key).filter(k => k.endsWith(".json"));

  const all = (await Promise.all(
    keys.map(k => store.get(k, { type: "json", consistency: "strong" }).catch(() => null))
  ));

  let changed = 0;
  await Promise.all(keys.map(async (k, i) => {
    const rec = all[i];
    if (!rec || rec.read) return;
    rec.read = true;
    changed += 1;
    await store.setJSON(k, rec).catch(() => {});
  }));

  return json({ ok: true, changed });
}

export async function onRequestDelete() {
  return json({ ok: false, error: "请用 GET 或 POST" }, 405);
}
