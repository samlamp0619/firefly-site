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

export function chatPolicy(user) {
  const verified = !!user?.verified;
  return { verified, paused: user?.chatPaused === true, limit: verified ? DAILY_VERIFIED : DAILY_NORMAL };
}

/* 上下文窗口：同一个 session 攒够这么多条就换一个。
 * AstrBot 是按 sessionId 记上下文的，换 id 就等于「重新开始聊」，
 * 模型不用把几十轮历史一起塞进 prompt，token 消耗和延迟都能压住。
 * 40 条约等于 20 轮对话，足够让 bot 记得刚才在聊什么。 */
const CTX_MAX = 40;

/* 被拦下时代替流萤说话的那段。语气按「萨姆的防御协议」走：
   冷静、机械、点到为止，不满足对方的要求，也不替流萤答应任何事。 */
const DEFENSE_TEXT = [
  "【萨姆·防御协议】",
  "",
  "检测到你的发言可能对流萤造成困扰，因此介入。",
  "通讯链路已暂时中断，我不会替她回应这条消息。",
  "",
  "请调整措辞——链路随时可以恢复。",
].join("\n");

/* 审查模块在 server/ 下（自建服务器才有）。EdgeOne 上 import 会失败，
   失败就等于没开审查，聊天不受影响。 */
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
        ? "登录过期了，重新登一次"
        : (proto === "http"
            ? "用 https:// 打开，http 下 Cookie 存不下来"
            : "先登录一下"),
      code: hasCookie ? "session_invalid" : "session_missing",
      proto,
    }, 401);
  }

  let body;
  try { body = await context.request.json(); } catch { return json({ ok: false, error: "刚才那下没成，再试一次" }, 400); }

  const text = clean(body.text, MAX_TEXT);

  /* 附件：只认本站 /uploads/ 下的东西。
     传外链一律丢——不然这里就成了别人拿来做 SSRF 的跳板。 */
  const attachments = (Array.isArray(body.attachments) ? body.attachments : [])
    .slice(0, 3)
    .map(a => ({
      url: String((a && a.url) || "").slice(0, 300),
      name: String((a && a.name) || "").slice(0, 80),
      type: String((a && a.type) || "file").slice(0, 10),
    }))
    .filter(a => a.url.indexOf("/uploads/") === 0);

  if (!text && !attachments.length) return json({ ok: false, error: "说点什么吧" }, 400);

  const store = getStore(STORE);
  const userStore = getStore(AUTH_STORE);

  /* 额度：黄V 宽松得多，普通用户每天 15 条 */
  const user = await userStore.get("users/" + me.uid + ".json", { type: "json", consistency: "strong" });
  const { verified, paused, limit } = chatPolicy(user);
  if (paused) return json({ ok: false, error: "管理员已暂停此账号的对话权限" }, 403);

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

  /* 内容审查。和社区不一样，聊天这边**必须同步拦**：
     消息一旦进了队列，桥接脚本就会拿去问 AstrBot，
     事后再撤回没有意义。所以宁可让用户多等半秒。
     审查本身失败（网络、额度）就放行，不能因为审核服务挂了就把聊天掐死。 */
  const reviewMod = await getReview();
  if (reviewMod) {
    try {
      const rv = await reviewMod.reviewChat(text);
      if (rv && rv.ok && rv.allow === false) {
        /* 不甩错误框，改用「萨姆的防御协议」回一句。
           这条回复直接写进 answers/，前端轮询时照常显示，
           看起来就是流萤那边回了一条冷冰冰的话。
           **不消耗配额**：这条消息根本没送到 AstrBot。 */
        const bid = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
        await store.setJSON("answers/" + bid + ".json", {
          id: bid,
          ts: Date.now(),
          text: DEFENSE_TEXT,
          error: "",
          defense: true,
        });
        return json({
          ok: true,
          id: bid,
          remaining: limit - used,
          limit,
          verified,
          blocked: true,
        });
      }
    } catch {
      /* 审查抛异常就当没审，继续发 */
    }
  }

  /* 上下文轮次：跨天不清零，按条数算——「聊得够多了就重置」才对。
     读一次 ctx 记录，写回合并进下面的 Promise.all，不多花一次往返。 */
  const ctxKey = "ctx/" + me.uid + ".json";
  const ctxRec = await store.get(ctxKey, { type: "json", consistency: "strong" });
  let ctxRound = Math.max(1, Number(ctxRec && ctxRec.round) || 1);
  let ctxCount = (Number(ctxRec && ctxRec.count) || 0) + 1;
  if (ctxCount > CTX_MAX) {
    ctxRound += 1;
    ctxCount = 1;
  }

  await Promise.all([
    store.setJSON("queue/" + now + "-" + id + ".json", {
      id, ts: now, text,
      regId: me.uid, sid: me.sid || "", name: me.name || "",
      /* sessionId 带上轮次：AstrBot 看到新 id 就当新对话，
         不会把上一轮攒的几十条历史继续往上堆 */
      sessionId: "web-" + me.uid + "-r" + ctxRound,
      /* 附件原样交给桥接脚本处理：它负责下载、上传到 AstrBot 换 attachment_id、
         再把 message 拼成 parts 数组。网站这边不知道 AstrBot 的存在。 */
      ...(attachments.length ? { attachments } : {}),
    }),
    store.setJSON(quotaKey, { count: used + 1, day, updatedAt: new Date(now).toISOString() }),
    store.setJSON(ctxKey, {
      round: ctxRound, count: ctxCount,
      updatedAt: new Date(now).toISOString(),
    }),
  ]);

  return json({
    ok: true, id,
    remaining: limit - used - 1, limit, verified,
    attachments: attachments.length,
    /* 刚刚换过窗口时告诉前端一声，好让用户知道 bot 会「忘掉」前面的内容 */
    ctxReset: ctxCount === 1 && ctxRound > 1,
  });
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
