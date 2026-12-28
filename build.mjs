#!/usr/bin/env node
/* EdgeOne 构建脚本
 * ============================================================
 * 做两件事：
 *   1) 同步 B 站投稿（失败不致命，保留仓库里现有的 videos.js）
 *   2) 给静态资源文件名加上内容哈希，并改写 HTML 里的引用
 *
 * 为什么要加哈希：
 *   EdgeOne 的默认浏览器缓存策略是「看文件名里有没有哈希」——
 *     带哈希（main.a1b2c3d4.js）→ max-age=31536000（一年）
 *     不带哈希（index.html / styles.css）→ max-age=0
 *   所以现在每次访问都要为 5 个 JS/CSS 各发一次条件请求。
 *   加上哈希后：没改动的文件浏览器直接用缓存、连请求都不发；
 *   改了内容的文件哈希跟着变，自然重新下载，不会出现新旧版本混用。
 *
 * 安全性：任何一步出错都直接抛异常 → 构建失败 → 不会发布半成品，
 *         线上仍然是上一次成功的部署。
 * ============================================================
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

// HTML 里需要改写的文件类型
const ASSET_EXT = /\.(?:js|css)$/i;
// 已经是 <name>.<8位十六进制>.<ext> 形式的，说明已处理过，跳过
const ALREADY_HASHED = /\.[0-9a-f]{8}\.(?:js|css)$/i;

const log = (...a) => console.log(...a);
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function sha8(buf) {
  return createHash("sha256").update(buf).digest("hex").slice(0, 8);
}

/** 从 HTML 里收集本地 JS/CSS 引用（相对路径、非外链、未加哈希） */
function collectAssets(html) {
  const found = new Set();
  const re = /(?:src|href)\s*=\s*["']([^"'#?]+)["']/gi;
  let m;
  while ((m = re.exec(html))) {
    const p = m[1];
    if (/^(?:[a-z]+:)?\/\//i.test(p) || p.startsWith("data:")) continue;  // 外链
    if (!ASSET_EXT.test(p)) continue;
    const clean = p.replace(/^\.\//, "");
    if (ALREADY_HASHED.test(clean)) continue;
    found.add(clean);
  }
  return [...found];
}

/** 处理一个 HTML 文件：产出哈希副本并改写引用 */
function processHtml(file) {
  if (!existsSync(file)) {
    log(`  [跳过] ${basename(file)} 不存在`);
    return [];
  }
  // Builds are repeatable: strip a previous content hash from local JS/CSS
  // references before collecting assets, otherwise a later build would skip
  // the page and keep pointing at stale files after the source changed.
  let before = readFileSync(file, "utf8");
  before = before.replace(/([^\s"'=]+)\.[0-9a-f]{8}(\.(?:js|css))(?=["'])/gi, "$1$2");
  const assets = collectAssets(before);
  if (!assets.length) {
    log(`  [跳过] ${basename(file)} 没有需要处理的本地资源`);
    return [];
  }

  const pairs = [];
  for (const rel of assets) {
    const abs = join(HERE, rel);
    if (!existsSync(abs)) {
      log(`  [警告] 找不到 ${rel}，保持原样`);
      continue;
    }
    let buf = readFileSync(abs);
    // Game submodules have a one-day HTTP cache. Version their import URLs
    // as well as the entry point, so the scene and rules update together.
    if (rel === "game.js") {
      buf = Buffer.from(buf.toString("utf8").replace(
        /from '(\.\/assets\/game\/[a-z]+\.js)'/g,
        (_, path) => "from '" + path + "?v=" + sha8(readFileSync(join(HERE, path))) + "'"
      ));
    }
    const base = basename(rel);
    const dot = base.lastIndexOf(".");
    const newBase = `${base.slice(0, dot)}.${sha8(buf)}${base.slice(dot)}`;
    const newRel = rel.slice(0, rel.length - base.length) + newBase;
    writeFileSync(join(dirname(abs), newBase), buf);
    pairs.push([rel, newRel]);
  }

  let after = before;
  for (const [oldRel, newRel] of pairs) {
    // 只替换属性值里那一处，避免 "main.js" 误伤 "domain.js" 这类子串
    const re = new RegExp(`(["'])(\\.\\/)?${escapeRe(oldRel)}(["'])`, "g");
    after = after.replace(re, (_all, q1, dotSlash, q2) => q1 + (dotSlash || "") + newRel + q2);
  }

  // 复核：改写后每个引用都必须真实存在，否则宁可让构建失败
  const missing = collectAssets(after).filter(p => !existsSync(join(HERE, p)));
  if (missing.length) {
    throw new Error(`${basename(file)} 改写后引用了不存在的文件：${missing.join("、")}`);
  }

  writeFileSync(file, after, "utf8");
  log(`  [OK] ${basename(file)}：改写 ${pairs.length} 个资源引用`);
  for (const [o, n] of pairs) log(`         ${o}  ->  ${n}`);
  return pairs;
}

function listFiles(root, relative = "") {
  const dir = join(root, relative);
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const next = relative ? join(relative, entry.name) : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(root, next));
    else out.push(next.replaceAll("\\", "/"));
  }
  return out;
}

function syncGameServiceWorker() {
  const swPath = join(HERE, "game-sw.js");
  const pagePath = join(HERE, "game.html");
  if (!existsSync(swPath) || !existsSync(pagePath)) return;

  const page = readFileSync(pagePath, "utf8");
  // collectAssets intentionally ignores already-hashed names for the normal
  // HTML rewrite pass.  The Service Worker needs the final hashed names, so
  // collect them independently here.
  const pageAssets = [];
  const pageAssetRe = /(?:src|href)\s*=\s*["']([^"'#?]+)["']/gi;
  let pageAssetMatch;
  while ((pageAssetMatch = pageAssetRe.exec(page))) {
    const rel = pageAssetMatch[1].replace(/^\.\//, "");
    if (!/\.(?:js|css)$/i.test(rel) || /^(?:[a-z]+:)?\/\//i.test(rel) || rel.startsWith("data:")) continue;
    pageAssets.push(`./${rel}`);
  }
  const entry = pageAssets.find(p => p.endsWith(".js"));
  const imports = entry ? [...readFileSync(join(HERE, entry), "utf8")
    .matchAll(/from '(\.\/assets\/game\/[a-z]+\.js(?:\?v=[a-f0-9]+)?)'/g)].map(m => m[1]) : [];
  const gameFiles = listFiles(join(HERE, "assets", "game"))
    .filter(p => p.endsWith(".webp") && !/^frames\/(alert|faces|toast)\.webp$/.test(p))
    .map(p => `./assets/game/${p}`);
  const vendorFiles = listFiles(join(HERE, "assets", "vendor"))
    .filter(p => ["BufferGeometryUtils.js", "three.module.js", "three.core.js"].includes(p))
    .map(p => `./assets/vendor/${p}`);
  const core = [...new Set([
    ...imports,
    ...pageAssets,
    ...vendorFiles,
    ...gameFiles,
  ])].sort();

  const signature = core.map(rel => {
    const abs = join(HERE, rel.slice(2).split("?")[0]);
    return existsSync(abs) ? `${rel}:${sha8(readFileSync(abs))}` : rel;
  }).join("|");
  const cacheName = `samlamp-night-game-${sha8(Buffer.from(signature))}`;
  let sw = readFileSync(swPath, "utf8");
  sw = sw.replace(/const CACHE = ['"][^'"]+['"];/, `const CACHE = '${cacheName}';`);
  sw = sw.replace(/const CORE = \[[\s\S]*?\];/, `const CORE = ${JSON.stringify(core, null, 2)};`);
  writeFileSync(swPath, sw, "utf8");
  log(`  [OK] game-sw.js：缓存 ${core.length} 个游戏资源，版本 ${cacheName}`);
}

// For a game-only release, leave other generated pages and the server alone.
if (process.argv.includes("--game-only")) {
  processHtml(join(HERE, "game.html"));
  syncGameServiceWorker();
  process.exit(0);
}

// ---------- 1. 同步 B 站投稿（尽力而为） ----------
log("=".repeat(52));
log("  萨姆萤光灯 · EdgeOne 构建");
log("=".repeat(52));
log("");
log("[1/3] 同步 B 站投稿（失败不影响构建）");
const sync = spawnSync(process.execPath, [join(HERE, "refresh-videos.mjs")], {
  cwd: HERE,
  stdio: "inherit",
});
if (sync.status !== 0) {
  log(`  [警告] 同步脚本退出码 ${sync.status}，沿用仓库里现有的 videos.js`);
}

// ---------- 2. 把当前访客数烤进 HTML ----------
/* 为什么要烤：
 *   访客数平时是页面加载后异步请求拿的，第一次访问（浏览器本地还没缓存）
 *   要等接口返回——Vercount 从国内要 1.8 秒左右，那段时间只显示「···」。
 *   Vercount 有一个只读接口（GET 带 url 参数，不会增加计数），
 *   所以构建时可以把当前数字直接写进 HTML，首访也能秒看到。
 *   浏览器加载后仍会用实时数据覆盖，所以烤进去的偏旧也没关系。 */
const VERCOUNT_READ = "https://events.vercount.one/api/v2/log";
const SITE_URL = "https://samlamp.top/";

const withCommas = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/* 先看本地 SQLite 有没有数：搬到自建服务器后，访客计数由 /api/count 自己维护，
 * Vercount 那边早就不涨了，再拿它烤进去会让每次构建都带一个过期的值。
 * 读不到（EdgeOne 上没有这个文件）再退回 Vercount。 */
async function readLocalCounter() {
  const dbPath = process.env.SAMLAMP_DB || "/srv/samlamp/data/blob.db";
  if (!existsSync(dbPath)) return null;
  let db = null;
  try {
    const { DatabaseSync } = await import("node:sqlite");
    db = new DatabaseSync(dbPath);
    const one = k => {
      const r = db.prepare("SELECT value FROM blobs WHERE store = 'count' AND key = ?").get(k);
      return r ? Number(r.value) : 0;
    };
    const uv = one("meta/site_uv");
    const pv = one("meta/site_pv");
    if (!Number.isFinite(uv) || !Number.isFinite(pv) || (uv === 0 && pv === 0)) return null;
    return { uv, pv };
  } catch {
    return null;
  } finally {
    try { if (db) db.close(); } catch { /* 已经关了 */ }
  }
}

async function fetchVercount() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(`${VERCOUNT_READ}?url=${encodeURIComponent(SITE_URL)}`, {
      signal: ctrl.signal,
      headers: { Accept: "application/json" },
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    const d = j && j.data;
    if (!d) throw new Error("返回里没有 data");
    return { uv: Number(d.site_uv), pv: Number(d.site_pv) };
  } finally {
    clearTimeout(timer);
  }
}

async function bakeCounter() {
  const file = join(HERE, "index.html");
  if (!existsSync(file)) return;
  const html = readFileSync(file, "utf8");
  if (!html.includes('id="vercount_value_site_uv"') || !html.includes('id="vercount_value_site_pv"')) {
    log("  [跳过] 页面里没有统计元素");
    return;
  }
  try {
    let uv = NaN, pv = NaN, from = "";

    const local = await readLocalCounter();
    if (local) {
      uv = local.uv; pv = local.pv; from = "本地 SQLite";
    } else {
      const d = await fetchVercount();
      uv = d.uv; pv = d.pv; from = "Vercount";
    }

    if (!Number.isFinite(uv) || !Number.isFinite(pv)) throw new Error("数值无效");

    /* 这两个元素长这样：
     *   <b id="vercount_value_site_uv">181</b>
     *   <b class="vc-pv" id="vercount_value_site_pv">···</b>
     * PV 那个带 class，所以标签里不能写死只认 id，得允许中间有其他属性。
     */
    const out = html
      .replace(/(<b[^>]*\bid="vercount_value_site_uv"[^>]*>)[^<]*(<\/b>)/, `$1${withCommas(uv)}$2`)
      .replace(/(<b[^>]*\bid="vercount_value_site_pv"[^>]*>)[^<]*(<\/b>)/, `$1${withCommas(pv)}$2`);
    if (out === html) {
      /* 替换前后一样，说明 HTML 里本来就是这两个数（上次构建烤过，没变），
         不是正则失配。以前这里报「没匹配到统计元素」，每次值不变就误报一次。 */
      log(`  [OK] 访客数没变化（${from}）：UV ${uv} / PV ${pv}`);
      return;
    }

    writeFileSync(file, out, "utf8");
    log(`  [OK] 已烤入当前访客数（${from}）：UV ${uv} / PV ${pv}`);
  } catch (e) {
    // 取不到就算了：页面保持「···」，浏览器加载后照样能拿到
    log(`  [警告] 取访客数失败（${e.message}），保留占位符，不影响构建`);
  }
}

log("");
log("[2/3] 把当前访客数烤进 HTML（让首访也能秒看到数字）");
await bakeCounter();

// ---------- 3. 资源哈希 ----------
log("");
log("[3/3] 给静态资源加内容哈希");
const total = [];
// 站点页面（备案通过，互动页面已恢复）
for (const page of ["index.html", "404.html", "exam.html", "community.html", "chat.html", "chat-preview.html", "profile.html", "settings.html", "p-dsfdt3i28u.html", "game.html"]) {
  total.push(...processHtml(join(HERE, page)));
}

syncGameServiceWorker();

log("");
log("=".repeat(52));
log(`[DONE] 构建完成，共处理 ${total.length} 个资源`);
log("=".repeat(52));
