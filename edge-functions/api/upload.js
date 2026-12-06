/**
 * 通用附件上传：POST /api/upload
 * 入参：{ data: "data:<mime>;base64,...", name?: "曲谱.pdf" }
 * 出参：{ ok, url, name, type, bytes, ext }
 *
 * 和头像那套分开：头像固定 256×256 webp 存 avatars/，
 * 这里存原样的附件，放 files/，用途是聊天里互相发文件。
 *
 * 校验顺序（任何一步不过就直接拒，不落盘）：
 *   1. 登录            2. base64 长度    3. 解码后大小
 *   4. 扩展名白名单    5. magic bytes
 *
 * 明确不收：svg（能塞 <script>）、exe/bat/ps1/js 这类可执行文件。
 */
import { getStore } from "@edgeone/pages-blob";

const STORE = "users";

/* 图片 3MB / 文档 8MB —— 服务器是 3M 带宽，再大就是给别人添堵 */
const MAX_IMAGE = 3 * 1024 * 1024;
const MAX_DOC = 8 * 1024 * 1024;
const MAX_DATA_LEN = 11 * 1024 * 1024;   // base64 比原始数据大三分之一

/* 扩展名 → [mime, 属于哪一类] */
const ALLOWED = {
  jpg: ["image/jpeg", "image"],
  jpeg: ["image/jpeg", "image"],
  png: ["image/png", "image"],
  gif: ["image/gif", "image"],
  webp: ["image/webp", "image"],
  pdf: ["application/pdf", "file"],
  txt: ["text/plain", "file"],
  md: ["text/markdown", "file"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "file"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "file"],
  zip: ["application/zip", "file"],
};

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

    return (await store.get("users/" + payload.uid + ".json", { type: "json", consistency: "strong" })) || null;
  } catch {
    return null;
  }
}

/* 靠头几个字节认格式，不信客户端声明的 MIME */
function sniffExt(b) {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
  if (b.length >= 12 &&
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf";
  /* zip 和 docx/xlsx 共用同一个魔数 */
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07)) return "zip";
  return "";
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

export async function onRequestPost(context) {
  const store = getStore(STORE);

  const me = await currentUser(context.request, store);
  if (!me || !me.regId) return json({ ok: false, error: "先登录再传文件" }, 401);

  let body;
  try {
    body = await context.request.json();
  } catch {
    return json({ ok: false, error: "刚才那下没成，再试一次" }, 400);
  }

  const data = String(body.data == null ? "" : body.data);
  if (!data) return json({ ok: false, error: "没有收到文件" }, 400);
  if (data.length > MAX_DATA_LEN) return json({ ok: false, error: "文件太大了" }, 413);

  const m = /^data:([\w/+.-]+);base64,(.+)$/i.exec(data);
  if (!m) return json({ ok: false, error: "文件格式看不懂" }, 400);

  /* 客户端给的文件名只用来记显示名和判断扩展名，不参与拼路径 */
  const rawName = String(body.name == null ? "" : body.name).trim().slice(0, 80);
  const nameExt = (/\.([A-Za-z0-9]{1,6})$/.exec(rawName) || [])[1];
  const claimExt = nameExt ? nameExt.toLowerCase() : "";

  if (claimExt && !ALLOWED[claimExt]) {
    return json({ ok: false, error: "不支持 ." + claimExt + " 这种格式" }, 415);
  }

  let bytes;
  try {
    bytes = Buffer.from(m[2], "base64");
  } catch {
    return json({ ok: false, error: "文件数据坏了" }, 400);
  }
  if (!bytes.length) return json({ ok: false, error: "文件是空的" }, 400);

  const sniffed = sniffExt(bytes);

  /* 扩展名和真实内容对不上就拦。txt/md 没有魔数，只认声明的扩展名 */
  let ext = "";
  if (sniffed) {
    if (claimExt && claimExt !== sniffed && !(sniffed === "zip" && (claimExt === "docx" || claimExt === "xlsx"))) {
      return json({ ok: false, error: "文件内容和扩展名对不上" }, 415);
    }
    ext = claimExt && (sniffed === "zip") ? claimExt : sniffed;
  } else if (claimExt === "txt" || claimExt === "md") {
    ext = claimExt;
  } else {
    return json({ ok: false, error: "只收 jpg / png / gif / webp / pdf / txt / md / docx / xlsx / zip" }, 415);
  }

  const info = ALLOWED[ext];
  if (!info) return json({ ok: false, error: "这个格式不支持" }, 415);

  const limit = info[1] === "image" ? MAX_IMAGE : MAX_DOC;
  if (bytes.length > limit) {
    const mb = Math.round(limit / 1024 / 1024);
    return json({ ok: false, error: (info[1] === "image" ? "图片" : "文件") + "不能超过 " + mb + "MB" }, 413);
  }

  let fsp;
  try {
    fsp = await fsMod();
  } catch {
    return json({ ok: false, error: "这台服务器存不了文件" }, 501);
  }

  const hash = (await sha256Hex(bytes)).slice(0, 20);
  const dir = uploadRoot().replace(/\/+$/, "") + "/files";
  const fileName = hash + "." + ext;
  const absPath = dir + "/" + fileName;
  const url = "/uploads/files/" + fileName;

  try {
    await fsp.mkdir(dir, { recursive: true });
    /* 同一个文件传两次只存一份：先看有没有 */
    let exists = true;
    try { await fsp.access(absPath); } catch { exists = false; }
    if (!exists) await fsp.writeFile(absPath, bytes);
  } catch (e) {
    return json({ ok: false, error: "存盘失败", detail: String((e && e.message) || e).slice(0, 160) }, 500);
  }

  return json({
    ok: true,
    url,
    name: rawName || fileName,
    type: info[1],
    mime: info[0],
    ext,
    bytes: bytes.length,
  });
}

export async function onRequestGet() {
  return json({ ok: false, error: "请用 POST" }, 405);
}
