/**
 * 头像：POST /api/avatar  { data: "data:image/webp;base64,..." }
 *       DELETE /api/avatar              恢复默认
 *
 * 为什么用 base64 JSON 而不是 multipart：
 *   前端本来就要用 canvas 把图压到 256×256，压完天然是一个 data URL，
 *   直接塞进 JSON 发过来最省事。后端不用手写 multipart 解析器。
 *   代价是体积大三分之一，但压完的头像只有 20~40KB，无所谓。
 *
 * 只认四种真实格式：jpeg / png / gif / webp。
 * 判断靠 magic bytes，不看客户端声明的 MIME —— 声明可以随便写。
 * 不收 SVG：SVG 里能塞 <script>，被当图片渲染就是存储型 XSS。
 *
 * 文件名带内容哈希：换头像 → 哈希变 → URL 变，浏览器缓存自然失效，
 * 不用在 URL 上挂 ?t=时间戳。
 */
import { getStore } from "@edgeone/pages-blob";

const STORE = "users";
const MAX_BYTES = 2 * 1024 * 1024;      // 解码后最大 2MB
const MAX_DATA_LEN = 3 * 1024 * 1024;   // base64 字符串长度上限

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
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

/* 会话只验签，够用了 —— 这个接口不是敏感操作，验一次签名就放行 */
let SECRET_CACHE = null;
async function getSecret(store) {
  if (SECRET_CACHE) return SECRET_CACHE;
  const cur = await store.get("meta/secret.json", { type: "json", consistency: "strong" });
  if (cur && cur.secret) { SECRET_CACHE = cur.secret; return SECRET_CACHE; }
  return null;
}

function b64urlDecode(str) {
  const s = String(str).replace(/-/g, "+").replace(/_/g, "/");
  const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
  const bin = atob(s + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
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
    const enc = new TextEncoder();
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

/* ---------- 格式嗅探 ---------- */

function sniff(bytes) {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", mime: "image/png" };
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return { ext: "gif", mime: "image/gif" };
  if (b.length >= 12 &&
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

async function sha256Hex(bytes) {
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, "0")).join("");
}

function uploadRoot() {
  try {
    return process.env.SAMLAMP_UPLOADS || "/srv/samlamp/uploads";
  } catch {
    return "/srv/samlamp/uploads";
  }
}

async function fsMod() {
  return import("node:fs/promises");
}

/* ---------- 上传 ---------- */

export async function onRequestPost(context) {
  const store = getStore(STORE);
  const user = await currentUser(context.request, store);
  if (!user || !user.regId) {
    return json({ ok: false, error: "先登录再换头像" }, 401);
  }

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: "刚才那下没成，再试一次" }, 400);
  }

  const data = String(body.data == null ? "" : body.data);
  if (!data) return json({ ok: false, error: "没有收到图片" }, 400);
  if (data.length > MAX_DATA_LEN) return json({ ok: false, error: "图片太大了，换个小的（2MB 以内）" }, 413);

  const m = /^data:([\w/+.-]+);base64,(.+)$/i.exec(data);
  if (!m) return json({ ok: false, error: "图片格式看不懂，换一张试试" }, 400);

  let bytes;
  try {
    bytes = Buffer.from(m[2], "base64");
  } catch {
    return json({ ok: false, error: "图片数据坏了，换一张试试" }, 400);
  }
  if (!bytes.length) return json({ ok: false, error: "图片是空的" }, 400);
  if (bytes.length > MAX_BYTES) return json({ ok: false, error: "图片太大了，换个小的（2MB 以内）" }, 413);

  const kind = sniff(bytes);
  if (!kind) {
    return json({ ok: false, error: "只支持 jpg / png / gif / webp" }, 415);
  }

  let fsp;
  try {
    fsp = await fsMod();
  } catch {
    return json({ ok: false, error: "这台服务器存不了文件" }, 501);
  }

  const hash = (await sha256Hex(bytes)).slice(0, 16);
  const relDir = "avatars";
  const name = user.regId + "-" + hash + "." + kind.ext;
  const absDir = uploadRoot().replace(/\/+$/, "") + "/" + relDir;
  const absPath = absDir + "/" + name;
  const url = "/uploads/" + relDir + "/" + name;

  try {
    await fsp.mkdir(absDir, { recursive: true });
    await fsp.writeFile(absPath, bytes);
  } catch (e) {
    return json({ ok: false, error: "存盘失败", detail: String(e && e.message ? e.message : e).slice(0, 160) }, 500);
  }

  const oldAvatar = user.avatar || "";
  const next = Object.assign({}, user, { avatar: url, avatarUpdatedAt: new Date().toISOString() });
  await store.setJSON("users/" + user.regId + ".json", next);

  /* 旧头像文件删掉，不然换十次留十个 */
  if (oldAvatar && oldAvatar !== url && oldAvatar.indexOf("/uploads/avatars/") === 0) {
    const oldPath = uploadRoot().replace(/\/+$/, "") + oldAvatar.replace("/uploads/", "/");
    fsp.unlink(oldPath).catch(() => {});
  }

  return json({ ok: true, avatar: url });
}

/* ---------- 恢复默认 ---------- */

export async function onRequestDelete(context) {
  const store = getStore(STORE);
  const user = await currentUser(context.request, store);
  if (!user || !user.regId) {
    return json({ ok: false, error: "先登录再改头像" }, 401);
  }

  const oldAvatar = user.avatar || "";
  const next = Object.assign({}, user, { avatar: "", avatarUpdatedAt: new Date().toISOString() });
  await store.setJSON("users/" + user.regId + ".json", next);

  if (oldAvatar && oldAvatar.indexOf("/uploads/avatars/") === 0) {
    try {
      const fsp = await fsMod();
      const oldPath = uploadRoot().replace(/\/+$/, "") + oldAvatar.replace("/uploads/", "/");
      await fsp.unlink(oldPath);
    } catch { /* 文件早没了也无所谓 */ }
  }

  return json({ ok: true, avatar: "" });
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
