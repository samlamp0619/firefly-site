import { onRequestGet as getAuth } from "./auth-me.js";

const encoder = new TextEncoder();
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;
const MAX_TRACKED_IPS = 4096;

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function requestIp(request) {
  return request.headers.get("X-Real-IP")
    || request.headers.get("CF-Connecting-IP")
    || request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim()
    || "unknown";
}

function rateState(ip, now) {
  if (attempts.size >= MAX_TRACKED_IPS && !attempts.has(ip)) {
    for (const [key, value] of attempts) {
      if (now - value.started >= WINDOW_MS) attempts.delete(key);
    }
    // Bound memory even if many one-off addresses arrive within one window.
    if (attempts.size >= MAX_TRACKED_IPS) attempts.delete(attempts.keys().next().value);
  }
  let item = attempts.get(ip);
  if (!item || now - item.started >= WINDOW_MS) item = { started: now, failures: 0 };
  attempts.set(ip, item);
  return item;
}

async function equalSecret(a, b) {
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const x = new Uint8Array(left), y = new Uint8Array(right);
  let different = 0;
  for (let i = 0; i < x.length; i++) different |= x[i] ^ y[i];
  return different === 0;
}

export async function onRequestPost(context) {
  const authResponse = await getAuth(context);
  let auth;
  try { auth = await authResponse.json(); } catch { auth = null; }
  if (!auth?.loggedIn) return json({ ok: false, error: "请先登录 Samlamp 账号" }, 401);

  const expected = String(context.env?.SAMLAMP_GAME_ACCESS_KEY || "");
  if (!expected) return json({ ok: false, error: "体验验证暂未配置" }, 503);

  const ip = requestIp(context.request);
  const now = Date.now();
  const state = rateState(ip, now);
  if (state.failures >= MAX_FAILURES) return json({ ok: false, error: "尝试次数过多，请稍后再试" }, 429);

  let input;
  try { input = await context.request.json(); } catch { input = null; }
  const supplied = typeof input?.key === "string" ? input.key.slice(0, 128) : "";
  if (!(await equalSecret(supplied, expected))) {
    state.failures++;
    return json({ ok: false, error: "体验密钥不正确" }, 403);
  }

  attempts.delete(ip);
  return json({ ok: true });
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
