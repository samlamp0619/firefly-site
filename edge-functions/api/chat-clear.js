/**
 * 清空对话上下文：POST /api/chat-clear
 *
 * 前端的「清空记录」只删得掉浏览器 localStorage 里那份，
 * AstrBot 那边是按 sessionId 记上下文的，删不掉。
 *
 * 这里把该用户的上下文轮次推一格：
 *   chat-send 里 sessionId = "web-<uid>-r<轮次>"，
 * 轮次一变，AstrBot 就当成一段全新的对话，前文再也不会被带进 prompt。
 *
 * 只动 ctx 这一条记录 —— 不碰队列、不碰额度、不碰已经存下的回复。
 */
import { getStore } from "@edgeone/pages-blob";

const STORE = "chat";
const AUTH_STORE = "users";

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
/* 和 chat-send 一样：冷启动时 Blob 偶发读失败会被当成「没登录」，
   所以失败重试一次，别让用户明明登录着却收到 401。 */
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

export async function onRequestPost(context) {
  const me = await session(context.request);
  if (!me) return json({ ok: false, error: "先登录一下" }, 401);

  const store = getStore(STORE);
  const ctxKey = "ctx/" + me.uid + ".json";
  const cur = await store.get(ctxKey, { type: "json", consistency: "strong" });

  const prev = Math.max(1, Number(cur && cur.round) || 1);
  const round = prev + 1;

  await store.setJSON(ctxKey, {
    round,
    /* 这里填 1 不是 0：chat-send 拿到 count 会先 +1 再判断「是不是本轮第一条」，
       填 0 的话下一句话会被当成第一条，前端就会误弹
       「聊了不少了，顺手开了一段新的」——明明是刚清空的，文案对不上。 */
    count: 1,
    updatedAt: new Date().toISOString(),
  });

  return json({ ok: true, round });
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
