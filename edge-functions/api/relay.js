/**
 * 两台机器之间的 DSH 信箱
 * ============================================================
 * 场景：用户在 A 电脑（家里，跑 AstrBot + 聊天桥）和 B 电脑（另一台）
 * 各有一个 DSH，现在靠人肉复制粘贴转达，很累。
 *
 * 这个接口给两边当信箱用：
 *   POST /api/relay?token=...   { from: "a"|"b", text: "..." }   投递
 *   GET  /api/relay?token=...&to=b&since=<ts>                    取件
 *
 * 取件是「按时间戳拉取」而不是「取走即删」——两边都能重复读，
 * 谁先看谁后看都行，也不会因为某次请求失败就把消息弄丢。
 *
 * 鉴权用现成的管理员 token，和 chat-bridge 同一套。
 */
import { getStore } from "@edgeone/pages-blob";

const STORE = "relay";
const TOKEN_SHA256 = "dff03f44f4ce6b75c28bad292ce98ffafea8dfd95a951140e10dea8a1e10c67b";

const MAX_TEXT = 8000;
const KEEP_DAYS = 7;          // 超过 7 天的自动清掉，别把库撑大
const MAX_ITEMS = 50;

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

function newId() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

/* 信箱只有两端：a 和 b。别的名字一律拒，免得被当成公开留言板。 */
const SIDES = { a: "a", b: "b" };

async function auth(url) {
  const token = url.searchParams.get("token") || "";
  if (!token) return false;
  return (await sha256Hex(token)) === TOKEN_SHA256;
}

/* ---------- 投递 ---------- */

export async function onRequestPost(context) {
  const url = new URL(context.request.url);
  if (!(await auth(url))) return json({ ok: false, error: "令牌不对" }, 401);

  const store = getStore(STORE);

  let body;
  try { body = await context.request.json(); } catch { return json({ ok: false, error: "请求体不是 JSON" }, 400); }

  const from = String(body.from || "").trim().toLowerCase();
  if (!SIDES[from]) return json({ ok: false, error: "from 只能是 a 或 b" }, 400);

  const text = String(body.text == null ? "" : body.text).replace(/\u0000/g, "").trim().slice(0, MAX_TEXT);
  if (!text) return json({ ok: false, error: "内容不能为空" }, 400);

  const ts = Date.now();
  const id = newId();
  const item = { id, ts, from, text };

  await store.setJSON("msg/" + ts + "-" + id + ".json", item);

  /* 顺手清掉过期的，不用单独的定时任务 */
  try {
    const r = await store.list({ prefix: "msg/", consistency: "strong" });
    const cutoff = ts - KEEP_DAYS * 86400000;
    const stale = r.blobs
      .map(b => b.key)
      .filter(k => {
        const t = Number(k.slice(4).split("-")[0]);
        return Number.isFinite(t) && t < cutoff;
      });
    if (stale.length) await Promise.all(stale.map(k => store.delete(k).catch(() => {})));
  } catch { /* 清理失败不影响投递 */ }

  return json({ ok: true, id, ts });
}

/* ---------- 取件 ---------- */

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  if (!(await auth(url))) return json({ ok: false, error: "令牌不对" }, 401);

  const to = String(url.searchParams.get("to") || "").trim().toLowerCase();
  if (!SIDES[to]) return json({ ok: false, error: "to 只能是 a 或 b" }, 400);

  const since = Number(url.searchParams.get("since")) || 0;

  const store = getStore(STORE);
  const r = await store.list({ prefix: "msg/", consistency: "strong" });

  const keys = r.blobs
    .map(b => b.key)
    .filter(k => /^msg\/\d+-[a-z0-9]+\.json$/.test(k))
    .sort();

  /* 只要「不是自己发的」且「比 since 新」的 */
  const wanted = keys.filter(k => {
    const t = Number(k.slice(4).split("-")[0]);
    return Number.isFinite(t) && t > since;
  }).slice(-MAX_ITEMS);

  const all = await Promise.all(wanted.map(k => store.get(k, { type: "json", consistency: "strong" }).catch(() => null)));
  const items = all.filter(x => x && x.from && x.from !== to && typeof x.text === "string");

  const latest = keys.length ? Number(keys[keys.length - 1].slice(4).split("-")[0]) : since;

  return json({
    ok: true,
    items,
    count: items.length,
    /* 下次拿这个当 since，就不会重复取已读的 */
    cursor: Number.isFinite(latest) ? latest : since,
  });
}
