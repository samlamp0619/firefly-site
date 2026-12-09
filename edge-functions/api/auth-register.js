/**
 * 注册：POST /api/auth-register
 * 入参 JSON：{ username, email, code, password, qq? }
 * 出参：{ ok, sid, username, email, qq, avatar }
 *
 * 邮箱必须是刚发过验证码、验证通过的那个；QQ 号选填。
 *
 * ── 为什么这么绕 ──────────────────────────────────────────────
 * EdgeOne Blob 没有原子自增、也没有 compare-and-swap，但「用户名唯一」
 * 「邮箱唯一」「SID 按注册顺序且不重号」都需要跨请求的互斥。
 *
 * 做法是「占位文件 + 等待 + 强一致列表 + 确定性裁决」：
 *   1. 每个竞争者写一个**以自己 regId 命名**的占位文件（永远不覆盖别人）
 *   2. 等 400ms，让同一波竞争者都写完
 *   3. 强一致 list 这个前缀，一次就能看到全部竞争者
 *   4. 按 regId 字典序排序，名次即结果（谁先谁后是确定的、可复现的）
 *
 * 因为占位文件互不覆盖，所以**没有任何人的记录会丢失**；
 * 裁决只看列表，所以并发下结果也唯一。
 *
 * ── SID ──────────────────────────────────────────────────────
 * claims/sid/<n>/ 里的占位文件**永久保留**，它就是号码占用表。
 * meta/counter.json 只是「下一个大概是几号」的提示，它过期了也不会错，
 * 顶多多试几轮。
 */
import { getStore } from "@edgeone/pages-blob";
import { verifyEmailCode } from "./auth-send-code.js";

const STORE = "users";
const LIMITS = { usernameMin: 2, usernameMax: 20, passwordMin: 8, passwordMax: 72 };
const PBKDF2_ITER = 100000;          // 探针实测 1 万次 6ms，10 万次约 60ms
const SETTLE_MS = 400;               // 等同一波竞争者写完
const SESSION_DAYS = 30;

const enc = new TextEncoder();
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
/* 手机号只认大陆 11 位。**这里不发短信**：
   个人主体在阿里云 / 腾讯云开不了短信服务（要企业实名 + 签名报备），
   所以手机号目前是「选填的联系方式」，不是「验证过的身份」。
   存储只留 sha256，和邮箱一个待遇，库里看不到明文号码。
   以后有了资质，加一个 /api/auth-send-sms 就能升级成真验证，数据不用迁。 */
const PHONE_RE = /^1[3-9]\d{9}$/;

/* ---------- 通用小工具 ---------- */

function json(obj, status = 200, extraHeaders) {
  const h = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  if (extraHeaders) Object.assign(h, extraHeaders);
  return new Response(JSON.stringify(obj), { status, headers: h });
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function b64url(bytes) {
  let s = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function hex(bytes) {
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/* 密码哈希：PBKDF2-SHA256 */
async function hashPassword(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256
  );
  return hex(bits);
}

/* 会话签名密钥：首次用时随机生成并存进 Blob；模块级缓存，命中就不用再读 */
let SECRET_CACHE = null;
async function getSecret(store) {
  if (SECRET_CACHE) return SECRET_CACHE;
  const cur = await store.get("meta/secret.json", { type: "json", consistency: "strong" });
  if (cur && cur.secret) {
    SECRET_CACHE = cur.secret;
    return SECRET_CACHE;
  }
  const fresh = hex(crypto.getRandomValues(new Uint8Array(32)));
  await store.setJSON("meta/secret.json", { secret: fresh, createdAt: new Date().toISOString() });
  SECRET_CACHE = fresh;
  return fresh;
}

async function signSession(store, payload) {
  const secret = await getSecret(store);
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return body + "." + b64url(sig);
}

function sessionCookie(value) {
  return "dsh_session=" + value +
    "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + (SESSION_DAYS * 24 * 3600);
}

/* ---------- 校验 ---------- */

function clean(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
}

function validate(body) {
  const username = clean(body.username, LIMITS.usernameMax);
  const email = clean(body.email, 120).toLowerCase();
  const code = clean(body.code, 10);
  const password = String(body.password == null ? "" : body.password);
  /* QQ 选填：填了才校验格式，空着就直接跳过 */
  const qq = clean(body.qq, 12).replace(/\D/g, "");
  /* 手机号也选填，同样只校验格式 */
  const phone = clean(body.phone, 11).replace(/\D/g, "");

  if (username.length < LIMITS.usernameMin) return { error: "用户名至少 " + LIMITS.usernameMin + " 个字" };
  if (!/^[\w\u4e00-\u9fa5·_-]+$/.test(username)) return { error: "用户名只能用中英文、数字、下划线、连字符" };
  if (!EMAIL_RE.test(email)) return { error: "邮箱格式看着不太对" };
  if (!/^\d{6}$/.test(code)) return { error: "验证码是 6 位数字" };
  if (password.length < LIMITS.passwordMin) return { error: "密码至少 " + LIMITS.passwordMin + " 位" };
  if (password.length > LIMITS.passwordMax) return { error: "密码最多 72 位" };
  if (qq && !/^\d{5,12}$/.test(qq)) return { error: "QQ 号要填 5~12 位数字，不填也行" };
  if (phone && !PHONE_RE.test(phone)) return { error: "手机号要填 11 位大陆号码，不填也行" };

  return { username, email, code, password, qq, phone };
}

/* 列出某个前缀下的占位文件，返回 regId 数组（按字典序） */
async function claimants(store, prefix) {
  const r = await store.list({ prefix, consistency: "strong" });
  return r.blobs
    .map(b => b.key.slice(prefix.length).replace(/\.json$/, ""))
    .filter(Boolean)
    .sort();
}

export async function onRequestPost(context) {
  const store = getStore(STORE);

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: "刚才那下没成，再试一次" }, 400);
  }

  const v = validate(body);
  if (v.error) return json({ ok: false, error: v.error }, 400);

  const { username, email, code, password, qq, phone } = v;
  const nameKey = await sha256Hex(username.toLowerCase());
  const emailKey = await sha256Hex(email);
  const phoneKey = phone ? await sha256Hex(phone) : "";

  /* --- 0. 先验验证码。放在最前面：码不对就别占用号段和用户名 --- */
  const codeCheck = await verifyEmailCode(store, email, code);
  if (codeCheck.error) return json({ ok: false, error: codeCheck.error }, 400);

  /* --- 1. 快速查表：已经存在就直接拒，省掉后面一整套流程。
         几个读并行，因为每次 Blob 读要 300ms 上下，串起来白等。 --- */
  const qqHitP = qq
    ? store.get("idx/qq-" + qq + ".json", { type: "json", consistency: "strong" })
    : Promise.resolve(null);
  const phoneHitP = phoneKey
    ? store.get("idx/phone-" + phoneKey + ".json", { type: "json", consistency: "strong" })
    : Promise.resolve(null);

  const [nameHit, emailHit, qqHit, phoneHit, counter] = await Promise.all([
    store.get("idx/name-" + nameKey + ".json", { type: "json", consistency: "strong" }),
    store.get("idx/email-" + emailKey + ".json", { type: "json", consistency: "strong" }),
    qqHitP,
    phoneHitP,
    store.get("meta/counter.json", { type: "json", consistency: "strong" }),
  ]);
  if (nameHit) return json({ ok: false, error: "这个用户名已经有人用了" }, 409);
  if (emailHit) return json({ ok: false, error: "这个邮箱已经注册过了" }, 409);
  if (qq && qqHit) return json({ ok: false, error: "这个 QQ 号已经注册过了" }, 409);
  if (phone && phoneHit) return json({ ok: false, error: "这个手机号已经注册过了" }, 409);

  const regId = crypto.randomUUID().replace(/-/g, "");
  const baseSid = (counter && Number(counter.lastSid)) || 0;
  const tryNo = baseSid + 1;

  /* --- 2. 写占位（都以 regId 命名，永不覆盖别人）--- */
  const claim = { regId, ts: new Date().toISOString() };
  const writeClaims = [
    store.setJSON("claims/name-" + nameKey + "/" + regId + ".json", claim),
    store.setJSON("claims/email-" + emailKey + "/" + regId + ".json", claim),
    store.setJSON("claims/sid-" + tryNo + "/" + regId + ".json", claim),
  ];
  if (qq) writeClaims.push(store.setJSON("claims/qq-" + qq + "/" + regId + ".json", claim));
  if (phoneKey) writeClaims.push(store.setJSON("claims/phone-" + phoneKey + "/" + regId + ".json", claim));
  await Promise.all(writeClaims);

  /* --- 3. 等同一波竞争者落盘，再一次性裁决 --- */
  await new Promise(r => setTimeout(r, SETTLE_MS));

  const qqListP = qq ? claimants(store, "claims/qq-" + qq + "/") : Promise.resolve([]);
  const phoneListP = phoneKey ? claimants(store, "claims/phone-" + phoneKey + "/") : Promise.resolve([]);

  const [nameList, emailList, qqList, phoneList, sidList] = await Promise.all([
    claimants(store, "claims/name-" + nameKey + "/"),
    claimants(store, "claims/email-" + emailKey + "/"),
    qqListP,
    phoneListP,
    claimants(store, "claims/sid-" + tryNo + "/"),
  ]);

  async function bail(msg, status) {
    // 输了就撤掉自己的占位，别占着位置
    const dels = [
      store.delete("claims/name-" + nameKey + "/" + regId + ".json"),
      store.delete("claims/email-" + emailKey + "/" + regId + ".json"),
      store.delete("claims/sid-" + tryNo + "/" + regId + ".json"),
    ];
    if (qq) dels.push(store.delete("claims/qq-" + qq + "/" + regId + ".json"));
    if (phoneKey) dels.push(store.delete("claims/phone-" + phoneKey + "/" + regId + ".json"));
    await Promise.all(dels).catch(() => {});
    return json({ ok: false, error: msg }, status);
  }

  if (!nameList.length || nameList[0] !== regId) {
    return bail("这个用户名已经有人用了", 409);
  }
  if (!emailList.length || emailList[0] !== regId) {
    return bail("这个邮箱已经注册过了", 409);
  }
  if (qq && (!qqList.length || qqList[0] !== regId)) {
    return bail("这个 QQ 号已经注册过了", 409);
  }
  if (phone && (!phoneList.length || phoneList[0] !== regId)) {
    return bail("这个手机号已经注册过了", 409);
  }

  /* --- 4. 算 SID：在 claimants 里的位置（1 起）--- */
  const rank = sidList.indexOf(regId) + 1;
  if (rank < 1) return bail("发号失败，请重试", 500);
  const sid = String(tryNo + rank - 1).padStart(6, "0");

  /* --- 5. 写快速查表 + 账号本体 + 号段提示，一起发，省掉两次串行等待 --- */
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashPassword(password, salt, PBKDF2_ITER);
  const now = new Date().toISOString();

  const user = {
    regId, username, email, qq, phone, sid,
    avatar: "",                 // 头像相对路径，空着就是默认头像
    salt: b64url(salt), iter: PBKDF2_ITER, hash,
    createdAt: now,
  };

  const writes = [
    store.setJSON("idx/name-" + nameKey + ".json", { regId, sid }),
    store.setJSON("idx/email-" + emailKey + ".json", { regId, sid }),
    store.setJSON("users/" + regId + ".json", user),
    /* 注册成功后把这个验证码作废，不能重放 */
    store.delete(codeCheck.codePath),
  ];
  if (qq) writes.push(store.setJSON("idx/qq-" + qq + ".json", { regId, sid }));
  if (phoneKey) writes.push(store.setJSON("idx/phone-" + phoneKey + ".json", { regId, sid }));
  /* 号段提示往上推；落后了也不要紧，claims 才是真源 */
  if (Number(sid) > baseSid) {
    writes.push(store.setJSON("meta/counter.json", { lastSid: Number(sid), updatedAt: now }));
  }
  await Promise.all(writes);

  /* --- 6. 直接发登录态，不用再登一次 --- */
  const token = await signSession(store, {
    uid: regId, sid, name: username, email, qq, phone,
    iat: Date.now(),
    exp: Date.now() + SESSION_DAYS * 24 * 3600 * 1000,
  });

  return json(
    { ok: true, sid, username, email, qq, phone, avatar: "" },
    200,
    { "Set-Cookie": sessionCookie(token) }
  );
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
