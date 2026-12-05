/**
 * 发送注册验证码：POST /api/auth-send-code  { email }
 * 出参：{ ok, cooldown, ttl, hint }
 *
 * 一套动作里做了四件事：
 *   1. 校验邮箱格式
 *   2. 冷却 / 每日次数限流（都记在同一个文件里，少一次往返）
 *   3. 查这个邮箱是不是已经注册过
 *   4. 生成 6 位码，只存 sha256，然后把明文发到邮箱
 *
 * 验证码本身**只存哈希**：数据库泄露也拿不到能用的码。
 *
 * SMTP 没配的时候返回 503，前端会把「收不到」的原因说清楚，
 * 不会让用户对着「发送失败」干瞪眼。
 */
import { getStore } from "@edgeone/pages-blob";

const STORE = "users";
const CODE_TTL_MS = 10 * 60 * 1000;   // 验证码 10 分钟有效
const COOLDOWN_MS = 60 * 1000;        // 同一个邮箱 60 秒只能发一次
const DAILY_MAX = 10;                 // 同一个邮箱一天最多 10 封
const MAX_TRIES = 5;                  // 验证码最多试 5 次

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

/* 北京时间当天，形如 2026-12-05 */
function bjDay() {
  const t = new Date(Date.now() + 8 * 3600 * 1000);
  return t.toISOString().slice(0, 10);
}

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/* SMTP 模块只在自建服务器上有；EdgeOne 上 import 会失败，这时候发不了信 */
let mailerMod;
async function getMailer() {
  if (mailerMod !== undefined) return mailerMod;
  try {
    mailerMod = await import("../../server/mailer.mjs");
  } catch {
    mailerMod = null;
  }
  return mailerMod;
}

function sixDigits() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 900000;
  return String(100000 + n);
}

function mailBody(code, minutes) {
  return [
    "萨姆萤光灯",
    "",
    "你的注册验证码是：" + code,
    "",
    minutes + " 分钟内有效，只能用来注册一次。",
    "如果不是你本人操作，直接忽略这封邮件就行，不用做任何事。",
    "",
    "—— ",
    "https://samlamp.top",
  ].join("\n");
}

export async function onRequestPost(context) {
  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: "刚才那下没成，再试一次" }, 400);
  }

  const email = String(body.email == null ? "" : body.email).trim().toLowerCase().slice(0, 120);
  if (!EMAIL_RE.test(email)) {
    return json({ ok: false, error: "邮箱格式看着不太对，再检查一下" }, 400);
  }

  const store = getStore(STORE);
  const emailKey = await sha256Hex(email);
  const codePath = "email/code-" + emailKey + ".json";
  const idxPath = "idx/email-" + emailKey + ".json";

  /* 一次并行读三样：验证码记录、邮箱占用表、发信模块状态 */
  const [rec, idx] = await Promise.all([
    store.get(codePath, { type: "json", consistency: "strong" }),
    store.get(idxPath, { type: "json", consistency: "strong" }),
  ]);

  if (idx) {
    return json({ ok: false, error: "这个邮箱已经注册过了，直接登录吧" }, 409);
  }

  const now = Date.now();
  const today = bjDay();
  const sameDay = rec && rec.day === today;
  const dayCount = sameDay ? Number(rec.dayCount) || 0 : 0;

  if (rec && rec.sentAt && now - rec.sentAt < COOLDOWN_MS) {
    const wait = Math.ceil((COOLDOWN_MS - (now - rec.sentAt)) / 1000);
    return json({ ok: false, error: "刚发过一封，等 " + wait + " 秒再点", cooldown: wait }, 429);
  }

  if (dayCount >= DAILY_MAX) {
    return json({ ok: false, error: "这个邮箱今天已经发够 " + DAILY_MAX + " 封了，明天再来" }, 429);
  }

  const mailer = await getMailer();
  if (!mailer) {
    return json({
      ok: false,
      error: "这台服务器上发不了邮件（没接 SMTP）",
      hint: "自建服务器需要在 systemd 里配 SAMLAMP_SMTP_*，见 deploy/README.md",
    }, 503);
  }
  if (typeof mailer.smtpConfigured === "function" && !mailer.smtpConfigured()) {
    return json({
      ok: false,
      error: "邮件服务还没配置，暂时发不出验证码",
      hint: "管理员需要在 systemd 里填 SAMLAMP_SMTP_HOST / USER / PASS",
    }, 503);
  }

  const code = sixDigits();
  const codeHash = await sha256Hex(email + ":" + code);
  const minutes = Math.round(CODE_TTL_MS / 60000);

  /* 先落盘再发信：发信失败的码也不会变成“能用但查不到”的孤儿 */
  await store.setJSON(codePath, {
    email,
    codeHash,
    exp: now + CODE_TTL_MS,
    tries: 0,
    sentAt: now,
    day: today,
    dayCount: dayCount + 1,
  });

  try {
    await mailer.sendMail({
      to: email,
      subject: "萨姆萤光灯 · 注册验证码 " + code,
      text: mailBody(code, minutes),
    });
  } catch (e) {
    /* 发不出去就把刚写的码作废，免得占用冷却时间 */
    await store.delete(codePath).catch(() => {});
    const msg = String(e && e.message ? e.message : e);
    console.error("[发信失败]", msg);
    return json({ ok: false, error: "邮件没发出去，稍后再试一次", detail: msg.slice(0, 160) }, 502);
  }

  return json({
    ok: true,
    cooldown: Math.round(COOLDOWN_MS / 1000),
    ttl: Math.round(CODE_TTL_MS / 60000),
  });
}

/* 注册流程里的校验函数，auth-register.js 直接 import 复用 */
export async function verifyEmailCode(store, email, code) {
  const emailKey = await sha256Hex(email);
  const codePath = "email/code-" + emailKey + ".json";
  const rec = await store.get(codePath, { type: "json", consistency: "strong" });

  if (!rec || !rec.codeHash) return { error: "先点「发验证码」，拿到邮件里的 6 位数字" };
  if (Date.now() > Number(rec.exp || 0)) {
    await store.delete(codePath).catch(() => {});
    return { error: "验证码过期了，重新发一封" };
  }
  if (Number(rec.tries) >= MAX_TRIES) {
    await store.delete(codePath).catch(() => {});
    return { error: "试错太多次，重新发一封" };
  }

  const got = await sha256Hex(email + ":" + String(code || "").trim());
  if (got !== rec.codeHash) {
    await store.setJSON(codePath, Object.assign({}, rec, { tries: Number(rec.tries || 0) + 1 })).catch(() => {});
    return { error: "验证码不对，再核对一下邮件" };
  }

  return { ok: true, codePath };
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
