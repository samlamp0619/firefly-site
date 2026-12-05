/**
 * 忘记密码：POST /api/auth-reset  { email, code, password }
 * 出参：{ ok, sid, username }
 *
 * 走的是和注册同一套邮箱验证码：先在设置页点「发验证码」，
 * 收到 6 位码之后带着新密码一起提交。
 *
 * 改完密码会写一个 pwdAt 时间戳，auth-me 会拿它和会话里的登录时间比：
 * 比它早的会话一律失效。这样「密码被盗 → 改了密码」之后，
 * 偷密码的那个人手里的 Cookie 也随之作废，不用等 30 天自然过期。
 */
import { getStore } from "@edgeone/pages-blob";
import { verifyEmailCode } from "./auth-send-code.js";

const STORE = "users";
const PBKDF2_ITER = 100000;
const PW_MIN = 8;
const PW_MAX = 72;

const enc = new TextEncoder();
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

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

function b64url(bytes) {
  let s = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hashPassword(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256
  );
  return hex(bits);
}

export async function onRequestPost(context) {
  const store = getStore(STORE);

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: "刚才那下没成，再试一次" }, 400);
  }

  const email = String(body.email == null ? "" : body.email).trim().toLowerCase().slice(0, 120);
  const code = String(body.code == null ? "" : body.code).trim().slice(0, 10);
  const password = String(body.password == null ? "" : body.password);

  if (!EMAIL_RE.test(email)) return json({ ok: false, error: "填一下注册时用的邮箱" }, 400);
  if (!/^\d{6}$/.test(code)) return json({ ok: false, error: "验证码是 6 位数字" }, 400);
  if (password.length < PW_MIN) return json({ ok: false, error: "新密码至少 " + PW_MIN + " 位" }, 400);
  if (password.length > PW_MAX) return json({ ok: false, error: "密码最多 " + PW_MAX + " 位" }, 400);

  /* 先验码，再看这个邮箱有没有号 —— 反过来的话，没注册的邮箱会先暴露「查无此号」 */
  const codeCheck = await verifyEmailCode(store, email, code);
  if (codeCheck.error) return json({ ok: false, error: codeCheck.error }, 400);

  const emailKey = await sha256Hex(email);
  const idx = await store.get("idx/email-" + emailKey + ".json", { type: "json", consistency: "strong" });
  if (!idx || !idx.regId) {
    return json({ ok: false, error: "这个邮箱还没注册过账号" }, 404);
  }

  const user = await store.get("users/" + idx.regId + ".json", { type: "json", consistency: "strong" });
  if (!user || !user.regId) {
    return json({ ok: false, error: "这个邮箱还没注册过账号" }, 404);
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashPassword(password, salt, PBKDF2_ITER);
  const now = Date.now();

  const next = Object.assign({}, user, {
    salt: b64url(salt),
    iter: PBKDF2_ITER,
    hash,
    pwdAt: now,
    pwdResetAt: new Date(now).toISOString(),
  });

  await Promise.all([
    store.setJSON("users/" + user.regId + ".json", next),
    /* 用完就作废，不能拿同一个码重置第二次 */
    store.delete(codeCheck.codePath),
  ]);

  return json({ ok: true, sid: user.sid, username: user.username });
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
