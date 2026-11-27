/**
 * 发消息给 bot：POST /api/chat-send  { text }
 * 出参：{ ok, id, remaining }
 *
 * 流程：写进 queue/ 队列 → 家里的桥接脚本取走 → 本地问 AstrBot → 写 answers/
 * 前端再轮询 /api/chat-fetch?id= 拿结果。
 *
 * 每天限额：普通用户 15 条，黄V 300 条（防止账号被盗后刷爆模型额度）。
 * 日期按北京时间算，不用运行时默认时区。
 */
import { getStore } from "@edgeone/pages-blob";

const STORE = "chat";
const AUTH_STORE = "users";
const MAX_TEXT = 500;
const DAILY_NORMAL = 15;
const DAILY_VERIFIED = 300;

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
/* 读会话密钥：失败**重试一次**。
   首次调用常常是冷启动，Blob 偶发读失败会被当成「没登录」，
   于是用户明明登录着却收到 401 —— 这类假 401 就是这么来的。 */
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

/* 北京时间当天，形如 2026-11-02 */
function bjDay() {
  const t = new Date(Date.now() + 8 * 3600 * 1000);
  return t.toISOString().slice(0, 10);
}

function clean(v, max) {
  return String(v == null ? "" : v)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

export async function onRequestPost(context) {
  /* 区分「没带 Cookie」和「Cookie 无效」，排查时能一眼看出是哪一种 */
  const hasCookie = !!readCookie(context.request, "dsh_session");
  const me = await session(context.request);
  if (!me) {
    /* 把请求协议一起返回：Cookie 带 Secure 标记，从 http:// 进来浏览器
       根本不会保存它，表现就是「登录成功但服务端收不到」。
       带上 proto 能一眼看出是不是这个原因。 */
    const proto = (context.request.headers.get("x-forwarded-proto") || "").toLowerCase()
      || new URL(context.request.url).protocol.replace(":", "");
    return json({
      ok: false,
      error: hasCookie
        ? "登录状态已失效，请退出后重新登录"
        : (proto === "http"
            ? "你正在用 http 访问，登录 Cookie 存不下来。请改用 https://samlamp.top"
            : "没有收到登录信息，请先登录"),
      code: hasCookie ? "session_invalid" : "session_missing",
      proto,
    }, 401);
  }

  let body;
  try { body = await context.request.json(); } catch { return json({ ok: false, error: "刚才那下没成，再试一次" }, 400); }

  const text = clean(body.text, MAX_TEXT);
  if (!text) return json({ ok: false, error: "说点什么吧" }, 400);
  if (text.length < 1) return json({ ok: false, error: "说点什么吧" }, 400);

  const store = getStore(STORE);
  const userStore = getStore(AUTH_STORE);

  /* 额度：黄V 宽松得多，普通用户每天 15 条 */
  const user = await userStore.get("users/" + me.uid + ".json", { type: "json", consistency: "strong" });
  const verified = !!(user && user.verified);
  const limit = verified ? DAILY_VERIFIED : DAILY_NORMAL;

  const day = bjDay();
  const quotaKey = "quota/" + me.uid + "-" + day + ".json";
  const quota = await store.get(quotaKey, { type: "json", consistency: "strong" });
  const used = (quota && Number(quota.count)) || 0;

  if (used >= limit) {
    return json({
      ok: false,
      error: verified
        ? "今天 " + DAILY_VERIFIED + " 条用完了，明天 0 点恢复"
        : "今天 " + DAILY_NORMAL + " 条用完了，明天 0 点恢复",
      remaining: 0,
      limit,
      verified,
    }, 429);
  }

  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const now = Date.now();

  await Promise.all([
    store.setJSON("queue/" + now + "-" + id + ".json", {
      id, ts: now, text,
      regId: me.uid, sid: me.sid || "", name: me.name || "",
      /* 每个用户一个固定 session，让 AstrBot 记住上下文 */
      sessionId: "web-" + me.uid,
    }),
    store.setJSON(quotaKey, { count: used + 1, day, updatedAt: new Date(now).toISOString() }),
  ]);

  return json({ ok: true, id, remaining: limit - used - 1, limit, verified });
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
