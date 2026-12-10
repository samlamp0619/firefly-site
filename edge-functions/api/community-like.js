/**
 * 点赞：POST /api/community-like  { postId }
 *
 * 一人一票，再点一次取消。票存在 likes/<postId>/<regId>.json ——
 * **文件名就是用户 id，所以写入天然幂等**，重复请求不会多算一票。
 *
 * 点赞数不存计数器，由 community-posts 在信息流里直接数文件个数，
 * 所以并发下不会出现「点了没加上」或「取消不了」的错账。
 */
import { getStore } from "@edgeone/pages-blob";
import { findPostKey, pushNotice, dropLikeNotices } from "./community-comments.js";

const STORE = "community";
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
async function getSecret() {
  if (SECRET_CACHE) return SECRET_CACHE;
  /* 读会话密钥重试一次：冷启动时 Blob 偶发读失败会被当成「没登录」，
     用户明明登录着却收到 401 —— 这类假 401 就是这么来的。 */
  for (let i = 0; i < 2; i++) {
    try {
      const store = getStore(AUTH_STORE);
      const cur = await store.get("meta/secret.json", { type: "json", consistency: "strong" });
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

  let body;
  try { body = await context.request.json(); } catch { return json({ ok: false, error: "刚才那下没成，再试一次" }, 400); }

  const postId = String(body.postId || "").replace(/[^a-z0-9]/g, "");
  if (!postId) return json({ ok: false, error: "缺少帖子 id" }, 400);

  const store = getStore(STORE);
  const key = "likes/" + postId + "/" + me.uid + ".json";

  /* 帖子本体只为了拿作者和正文摘要 —— 通知要用。
     拿不到不影响点赞本身，后面的通知步骤直接跳过。 */
  let post = null;
  try {
    const postKey = await findPostKey(store, postId);
    if (postKey) post = await store.get(postKey, { type: "json", consistency: "strong" });
  } catch { /* 忽略 */ }

  const cur = await store.get(key, { type: "json", consistency: "strong" });
  if (cur) {
    await store.delete(key);
    /* 取消赞 → 收回对应的通知，别让人看到「xxx 赞了你」点进去却没赞 */
    if (post && post.regId) {
      dropLikeNotices(store, post.regId, me.uid, postId).catch(() => {});
    }
    const lk = await store.list({ prefix: "likes/" + postId + "/", consistency: "strong" });
    return json({ ok: true, liked: false, likeCount: lk.blobs.length });
  }

  const ts = Date.now();
  await store.setJSON(key, { ts });

  /* 通知帖子作者。自己赞自己不打扰。 */
  if (post && post.regId && post.regId !== me.uid) {
    pushNotice(store, post.regId, ts + "-l-" + me.uid + "-" + postId, {
      id: "like-" + postId + "-" + me.uid,
      ts,
      kind: "like",
      postId,
      postBody: String(post.body || "").slice(0, 80),
      fromRegId: me.uid,
      fromName: me.name || "匿名",
      fromSid: me.sid || "",
      body: "",
      read: false,
    }).catch(() => {});
  }

  const lk = await store.list({ prefix: "likes/" + postId + "/", consistency: "strong" });
  return json({ ok: true, liked: true, likeCount: lk.blobs.length });
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
