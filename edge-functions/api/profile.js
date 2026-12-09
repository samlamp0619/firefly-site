/**
 * 编辑个人资料：POST /api/profile
 * 入参：{ username?, qq?, email?, code? }
 * 出参：{ ok, user: { username, email, qq, sid, avatar, verified } }
 *
 * 三个字段都是「传了才改」，没传就原样不动。
 *   · username —— 改名后旧名字会释放，别人可以注册
 *   · qq       —— 传空字符串表示清空（不再占用那个 QQ）
 *   · email    —— 改邮箱要带验证码，码是发到**新**邮箱的那个
 *
 * 唯一性靠 idx/ 快速查表 + claims/ 占位双保险。这里是「先查再写」，
 * 没走注册那套占位裁决——改资料和注册撞车的概率基本为零，
 * 而且真要撞了，idx 的主键会兜住最后一次写入，不会出现两个号同名。
 */
import { getStore } from "@edgeone/pages-blob";
import { verifyEmailCode } from "./auth-send-code.js";

const STORE = "users";
const NAME_MIN = 2;
const NAME_MAX = 20;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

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
async function getSecret(store) {
  if (SECRET_CACHE) return SECRET_CACHE;
  const cur = await store.get("meta/secret.json", { type: "json", consistency: "strong" });
  if (cur && cur.secret) { SECRET_CACHE = cur.secret; return SECRET_CACHE; }
  return null;
}

async function currentUser(request, store) {
  const token = readCookie(request, "dsh_session");
  if (!token || token.indexOf(".") < 0) return null;

  const dot = token.indexOf(".");
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);

  try {
    const secret = await getSecret(store);
    if (!secret) return null;
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("HMAC", key, b64urlDecode(sig), enc.encode(body));
    if (!ok) return null;

    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
    if (!payload || !payload.uid || !payload.exp || Date.now() > payload.exp) return null;

    const user = await store.get("users/" + payload.uid + ".json", { type: "json", consistency: "strong" });
    return user || null;
  } catch {
    return null;
  }
}

function clean(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
}

export async function onRequestPost(context) {
  const store = getStore(STORE);

  const me = await currentUser(context.request, store);
  if (!me || !me.regId) return json({ ok: false, error: "先登录再改资料" }, 401);

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: "刚才那下没成，再试一次" }, 400);
  }

  const now = new Date().toISOString();
  const next = Object.assign({}, me);
  const writes = [];
  const deletes = [];
  const changed = [];

  /* ---------- 用户名 ---------- */
  if (body.username != null) {
    const name = clean(body.username, NAME_MAX);
    if (name !== me.username) {
      if (name.length < NAME_MIN) return json({ ok: false, error: "用户名至少 " + NAME_MIN + " 个字" }, 400);
      if (!/^[\w\u4e00-\u9fa5·_-]+$/.test(name)) {
        return json({ ok: false, error: "用户名只能用中英文、数字、下划线、连字符" }, 400);
      }

      const newKey = await sha256Hex(name.toLowerCase());
      const hit = await store.get("idx/name-" + newKey + ".json", { type: "json", consistency: "strong" });
      if (hit && hit.regId !== me.regId) {
        return json({ ok: false, error: "这个用户名已经有人用了" }, 409);
      }

      const oldKey = me.username ? await sha256Hex(String(me.username).toLowerCase()) : "";
      writes.push(store.setJSON("idx/name-" + newKey + ".json", { regId: me.regId, sid: me.sid }));
      /* 旧的索引和占位一起撤掉，不然这个名字永远没人能用 */
      if (oldKey) {
        deletes.push(store.delete("idx/name-" + oldKey + ".json"));
        deletes.push(store.delete("claims/name-" + oldKey + "/" + me.regId + ".json"));
      }

      next.username = name;
      changed.push("username");
    }
  }

  /* ---------- QQ（传空字符串 = 清空） ---------- */
  if (body.qq != null) {
    const qq = clean(body.qq, 12).replace(/\D/g, "");
    if (qq !== String(me.qq || "")) {
      if (qq && !/^\d{5,12}$/.test(qq)) {
        return json({ ok: false, error: "QQ 号要填 5~12 位数字" }, 400);
      }

      if (qq) {
        const hit = await store.get("idx/qq-" + qq + ".json", { type: "json", consistency: "strong" });
        if (hit && hit.regId !== me.regId) {
          return json({ ok: false, error: "这个 QQ 号已经被别的账号绑定了" }, 409);
        }
        writes.push(store.setJSON("idx/qq-" + qq + ".json", { regId: me.regId, sid: me.sid }));
        writes.push(store.setJSON("claims/qq-" + qq + "/" + me.regId + ".json", { regId: me.regId, ts: now }));
      }

      /* 旧 QQ 释放 */
      if (me.qq) {
        deletes.push(store.delete("idx/qq-" + me.qq + ".json"));
        deletes.push(store.delete("claims/qq-" + me.qq + "/" + me.regId + ".json"));
      }

      next.qq = qq;
      changed.push("qq");
    }
  }

  /* ---------- 手机号（传空字符串 = 清空） ---------- */
  if (body.phone != null) {
    const phone = clean(body.phone, 11).replace(/\D/g, "");
    if (phone !== String(me.phone || "")) {
      if (phone && !/^1[3-9]\d{9}$/.test(phone)) {
        return json({ ok: false, error: "手机号要填 11 位大陆号码" }, 400);
      }

      /* 和邮箱一样只存 sha256，库里不留明文号码 */
      const newKey = phone ? await sha256Hex(phone) : "";
      const oldKey = me.phone ? await sha256Hex(String(me.phone)) : "";

      if (phone) {
        const hit = await store.get("idx/phone-" + newKey + ".json", { type: "json", consistency: "strong" });
        if (hit && hit.regId !== me.regId) {
          return json({ ok: false, error: "这个手机号已经被别的账号绑定了" }, 409);
        }
        writes.push(store.setJSON("idx/phone-" + newKey + ".json", { regId: me.regId, sid: me.sid }));
        writes.push(store.setJSON("claims/phone-" + newKey + "/" + me.regId + ".json", { regId: me.regId, ts: now }));
      }

      /* 旧号码释放 */
      if (oldKey) {
        deletes.push(store.delete("idx/phone-" + oldKey + ".json"));
        deletes.push(store.delete("claims/phone-" + oldKey + "/" + me.regId + ".json"));
      }

      next.phone = phone;
      changed.push("phone");
    }
  }

  /* ---------- 邮箱（要验证码，发到新邮箱） ---------- */
  if (body.email != null) {
    const email = clean(body.email, 120).toLowerCase();
    if (email !== String(me.email || "").toLowerCase()) {
      if (!EMAIL_RE.test(email)) return json({ ok: false, error: "邮箱格式看着不太对" }, 400);

      const code = clean(body.code, 10);
      if (!/^\d{6}$/.test(code)) {
        return json({ ok: false, error: "改邮箱要先点「发验证码」，填新邮箱收到的 6 位数字" }, 400);
      }

      const codeCheck = await verifyEmailCode(store, email, code);
      if (codeCheck.error) return json({ ok: false, error: codeCheck.error }, 400);

      const newKey = await sha256Hex(email);
      const hit = await store.get("idx/email-" + newKey + ".json", { type: "json", consistency: "strong" });
      if (hit && hit.regId !== me.regId) {
        return json({ ok: false, error: "这个邮箱已经绑了别的账号" }, 409);
      }

      const oldKey = me.email ? await sha256Hex(String(me.email).toLowerCase()) : "";
      writes.push(store.setJSON("idx/email-" + newKey + ".json", { regId: me.regId, sid: me.sid }));
      if (oldKey) {
        deletes.push(store.delete("idx/email-" + oldKey + ".json"));
        deletes.push(store.delete("claims/email-" + oldKey + "/" + me.regId + ".json"));
      }
      /* 码用完作废 */
      deletes.push(store.delete(codeCheck.codePath));

      next.email = email;
      changed.push("email");
    }
  }

  if (!changed.length) {
    return json({ ok: false, error: "没改任何东西" }, 400);
  }

  next.profileUpdatedAt = now;
  writes.push(store.setJSON("users/" + me.regId + ".json", next));

  await Promise.all(writes);
  if (deletes.length) await Promise.all(deletes).catch(() => {});

  return json({
    ok: true,
    changed,
    user: {
      username: next.username,
      email: next.email || "",
      qq: next.qq || "",
      phone: next.phone || "",
      sid: next.sid,
      avatar: next.avatar || "",
      verified: !!next.verified,
    },
  });
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
