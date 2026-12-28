import { adminToken } from "../admin-token.js";
/**
 * 社区帖子：/api/community-posts
 *
 *   GET    ?cursor=<ts>&limit=12   信息流（所有人可看；登录了会带上「我赞过没」）
 *   POST   { body }                发帖（必须登录）
 *   DELETE ?id=<postId>            删自己的帖（管理员可以用 token 删任何人的）
 *
 * 键设计：posts/<13位时间戳>-<id>.json —— 键本身按时间可排序，
 * 所以 list 一次就能拿到「最新的在前」，不用读全部帖子再排。
 *
 * 点赞数/评论数是存在帖子记录里的缓存值（Blob 没有原子自增，并发下可能少记一两笔，
 * 管理员可以 recount 修正）；「我赞过没」以 likes/<id>/<我的regId> 这个文件为准，绝对准确。
 */
import { getStore } from "@edgeone/pages-blob";

const STORE = "community";
const AUTH_STORE = "users";
const TOKEN_SHA256 = "dff03f44f4ce6b75c28bad292ce98ffafea8dfd95a951140e10dea8a1e10c67b";
const MAX_BODY = 1000;
const MAX_IMAGES = 4;
const FEED_LIMIT = 12;
const POST_COOLDOWN_MS = 60 * 1000;     // 同一人 1 分钟只能发 1 条

/* 只接受本站 /api/upload 产出的图片地址（20 位内容哈希 + 扩展名） */
const IMAGE_URL_RE = /^\/uploads\/files\/[0-9a-f]{20}\.(?:jpg|jpeg|png|gif|webp)$/i;

function parseImages(raw) {
  if (raw == null) return { ok: true, list: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "图片参数不对" };
  if (raw.length > MAX_IMAGES) return { ok: false, error: "最多放 " + MAX_IMAGES + " 张图片" };
  const list = [];
  for (const item of raw) {
    if (typeof item !== "string") return { ok: false, error: "图片地址不合法" };
    const url = item.trim();
    if (!IMAGE_URL_RE.test(url)) return { ok: false, error: "图片地址不合法" };
    if (!list.includes(url)) list.push(url);
  }
  return { ok: true, list };
}

function imagesOf(p) {
  if (!Array.isArray(p && p.images)) return [];
  return p.images.filter(u => typeof u === "string" && IMAGE_URL_RE.test(u)).slice(0, MAX_IMAGES);
}

const enc = new TextEncoder();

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

function hex(bytes) {
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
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

/* ---------- 会话校验（密钥存在 users 库里，模块级缓存） ---------- */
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
  return null;   // 还没人注册过 → 不存在会话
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
    return p;   // { uid, sid, name, qq, exp }
  } catch {
    return null;
  }
}

async function isAdmin(request) {
  const token = adminToken(request);
  if (!token) return false;
  return (await sha256Hex(token)) === TOKEN_SHA256;
}

function clean(v, max) {
  return String(v == null ? "" : v)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

function newId() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}

/* ---------- AI 审查 ---------- *
 * 先发后审：发帖立刻返回，审查在后台跑，跑完再把状态从 pending 改掉。
 * 审查模块放在 server/ 下（自建服务器才有），EdgeOne 上 import 会失败，
 * 失败就等于没开这个功能，不影响发帖。
 */

let reviewMod;
async function getReview() {
  if (reviewMod !== undefined) return reviewMod;
  try {
    reviewMod = await import("../../server/review.mjs");
  } catch {
    reviewMod = null;
  }
  return reviewMod;
}

/* pending 超过这么久就当通过 —— 进程重启丢了后台任务也不至于把帖子永久藏住 */
const PENDING_GRACE_MS = 10 * 60 * 1000;

export function reviewStateOf(p) {
  const s = String((p && p.status) || "ok");
  if (s === "pending" && Date.now() - Number((p && p.ts) || 0) > PENDING_GRACE_MS) return "ok";
  return s;
}

/* 不 await：请求已经返回了，Node 会继续把这条后台任务跑完 */
export async function scheduleReview(store, key, text) {
  const mod = await getReview();
  if (!mod) return;

  let rec;
  try {
    rec = await mod.reviewText(text);
  } catch (e) {
    rec = { ok: false, verdict: "PASS", reason: "", error: String((e && e.message) || e) };
  }

  try {
    const cur = await store.get(key, { type: "json", consistency: "strong" });
    if (!cur || cur.moderatedAt) return;
    const next = Object.assign({}, cur, {
      status: rec.verdict === "BLOCK" ? "blocked" : "ok",
      reviewReason: rec.reason || "",
      reviewAt: new Date().toISOString(),
      reviewSkipped: rec.verdict === "SKIP",
      reviewError: rec.ok ? "" : String(rec.error || "").slice(0, 200),
    });
    await store.setJSON(key, next);
    console.log("[审查] " + key + " → " + next.status +
      (next.reviewReason ? "（" + next.reviewReason + "）" : "") +
      (next.reviewError ? " [异常 " + next.reviewError.slice(0, 60) + "]" : ""));
  } catch (e) {
    console.error("[审查] 写回失败：" + ((e && e.message) || e));
  }
}

/* 作者信息（黄V + 头像）：同一个作者在一页里只查一次。
   以前只查 verified，现在顺手把头也带上——反正读的是同一条记录。 */
const AUTHOR_CACHE = new Map();
async function authorMeta(regId) {
  if (!regId) return { verified: false, avatar: "" };
  if (AUTHOR_CACHE.has(regId)) return AUTHOR_CACHE.get(regId);
  let meta = { verified: false, avatar: "" };
  try {
    const u = await getStore(AUTH_STORE).get("users/" + regId + ".json", { type: "json", consistency: "strong" });
    if (u) meta = { verified: !!u.verified, avatar: u.avatar || "" };
  } catch { /* 读不到就用默认 */ }
  AUTHOR_CACHE.set(regId, meta);
  return meta;
}

/* ---------- 信息流 ---------- */
async function feed(context, store) {
  const url = new URL(context.request.url);
  const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit"), 10) || FEED_LIMIT, 1), 30);
  const cursor = parseInt(url.searchParams.get("cursor"), 10) || 0;   // 只取比它更早的

  const me = await session(context.request);

  const r = await store.list({ prefix: "posts/", consistency: "strong" });
  /* 键形如 posts/1762000000000-abc123.json，按时间倒序 */
  let keys = r.blobs.map(b => b.key).filter(k => /^posts\/\d+-[a-z0-9]+\.json$/.test(k));
  keys.sort().reverse();
  if (cursor) keys = keys.filter(k => Number(k.slice(6).split("-")[0]) < cursor);
  const page = keys.slice(0, limit);

  const posts = await Promise.all(page.map(async key => {
    const p = await store.get(key, { type: "json", consistency: "strong" });
    if (!p) return null;

    /* 审查状态：被拦下的谁都不给看；审核中的只有作者自己能看 */
    const st = reviewStateOf(p);
    const isMine = !!(me && me.uid === p.regId);
    if (st === "blocked") return null;
    if (st === "pending" && !isMine) return null;

    /* 点赞数直接从 likes/<id>/ 下的文件数出来——不存计数器，
       所以永远准确，也不会因为并发丢掉某一票。 */
    let likeCount = 0;
    let liked = false;
    try {
      const lk = await store.list({ prefix: "likes/" + p.id + "/", consistency: "strong" });
      likeCount = lk.blobs.length;
      if (me) liked = lk.blobs.some(b => b.key.indexOf("/" + me.uid + ".json") > 0);
    } catch { /* 读不到就当 0，不影响别的 */ }

    const meta = await authorMeta(p.regId);
    return {
      id: p.id,
      ts: p.ts,
      name: p.name,
      sid: p.sid,
      body: p.body,
      images: imagesOf(p),
      likeCount,
      commentCount: Number(p.commentCount) || 0,
      liked,
      mine: isMine,
      verified: meta.verified,
      avatar: meta.avatar,
      status: st,
      reviewReason: p.reviewReason || "",
      regId: p.regId,
    };
  }));

  return json({
    ok: true,
    loggedIn: !!me,
    posts: posts.filter(Boolean).map(({ regId, ...rest }) => rest),   // regId 不外传
    nextCursor: page.length === limit ? Number(page[page.length - 1].slice(6).split("-")[0]) : 0,
  });
}

/* ---------- 发帖 ---------- */
export async function communityMuted(regId) {
  const user = await getStore(AUTH_STORE).get("users/" + regId + ".json", { type: "json", consistency: "strong" });
  return user?.communityMuted === true;
}

async function create(context, store) {
  const me = await session(context.request);
  if (!me) return json({ ok: false, error: "先登录一下" }, 401);
  if (await communityMuted(me.uid)) return json({ ok: false, error: "此账号已被社区禁言，暂时不能发帖或评论" }, 403);

  let body;
  try { body = await context.request.json(); } catch { return json({ ok: false, error: "刚才那下没成，再试一次" }, 400); }

  const text = clean(body.body, MAX_BODY);
  const parsedImages = parseImages(body.images);
  if (!parsedImages.ok) return json({ ok: false, error: parsedImages.error }, 400);
  const images = parsedImages.list;

  if (!text && !images.length) return json({ ok: false, error: "写点什么或者放几张图片吧" }, 400);
  if (text && text.length < 2) return json({ ok: false, error: "多写几个字吧" }, 400);

  /* 频率限制 */
  const rlKey = "rl/" + me.uid + ".json";
  const rl = await store.get(rlKey, { type: "json", consistency: "strong" });
  const now = Date.now();
  if (rl && rl.lastPost && now - rl.lastPost < POST_COOLDOWN_MS) {
    const wait = Math.ceil((POST_COOLDOWN_MS - (now - rl.lastPost)) / 1000);
    return json({ ok: false, error: "慢一点，等 " + wait + " 秒" }, 429);
  }

  const id = newId();
  const postKey = "posts/" + now + "-" + id + ".json";
  const post = {
    id, ts: now,
    regId: me.uid, name: me.name || "匿名", sid: me.sid || "",
    body: text, images, commentCount: 0,
    /* 先挂 pending：作者自己看得到，别人等审查过了才看得到 */
    status: "pending",
  };

  await Promise.all([
    store.setJSON(postKey, post),
    store.setJSON(rlKey, Object.assign({}, rl || {}, { lastPost: now })),
  ]);

  /* 后台审，等它返回就太慢了 */
  scheduleReview(store, postKey, text);

  return json({ ok: true, post: {
    id, ts: now, name: post.name, sid: post.sid, body: text, images,
    likeCount: 0, commentCount: 0, liked: false, mine: true, status: "pending",
  } });
}

/* ---------- 删帖 ---------- */
async function remove(context, store) {
  const me = await session(context.request);
  const admin = await isAdmin(context.request);
  if (!me && !admin) return json({ ok: false, error: "先登录一下" }, 401);

  const id = (new URL(context.request.url).searchParams.get("id") || "").replace(/[^a-z0-9]/g, "");
  if (!id) return json({ ok: false, error: "缺少帖子 id" }, 400);

  const r = await store.list({ prefix: "posts/", consistency: "strong" });
  const key = r.blobs.map(b => b.key).find(k => k.indexOf("-" + id + ".json") > 0);
  if (!key) return json({ ok: false, error: "这条帖子没了" }, 404);

  const p = await store.get(key, { type: "json", consistency: "strong" });
  if (!p) return json({ ok: false, error: "这条帖子没了" }, 404);
  if (!admin && p.regId !== me.uid) return json({ ok: false, error: "只能删自己的帖子" }, 403);

  await store.delete(key);
  return json({ ok: true, deleted: id });
}

export async function onRequestGet(context) {
  return feed(context, getStore(STORE));
}

export async function onRequestPost(context) {
  return create(context, getStore(STORE));
}

export async function onRequestDelete(context) {
  return remove(context, getStore(STORE));
}
