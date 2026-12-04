/* 萨姆萤光灯 · 个人主页脚本 */
(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ================= 背景图：实时池 + 本地兜底 + 只看实时开关 ================= */
  /* 每张本地图都有两个尺寸：
       url   原图，1920 宽（211~567KB）—— 桌面用
       urlSm 窄屏图，800 宽（57~166KB）—— 手机/竖屏平板用，省约 70% 流量
     手机屏幕只有 390 CSS px，就算 DPR 2 也只需要 780px，加载 1920 宽纯属浪费。 */
  const LOCAL_BG = [
    { url: "assets/bg/bg-140591786.jpg", urlSm: "assets/bg/bg-140591786-s.jpg", credit: "背景 © Pixiv 140591786" },
    { url: "assets/bg/bg-144019913.jpg", urlSm: "assets/bg/bg-144019913-s.jpg", credit: "背景 © Pixiv 144019913「春日手信」" },
    { url: "assets/bg/bg-139886638.jpg", urlSm: "assets/bg/bg-139886638-s.jpg", credit: "背景 © Pixiv 139886638「萤涟蝶梦」" },
    { url: "assets/bg/bg-143979655.jpg", urlSm: "assets/bg/bg-143979655-s.jpg", credit: "背景 © Pixiv 143979655" },
    { url: "assets/bg/bg-141185006.jpg", urlSm: "assets/bg/bg-141185006-s.jpg", credit: "背景 © Pixiv 141185006" },
  ];

  /* 按视口宽度挑尺寸。820px 以上（笔记本/桌面）用原图；以下用 -s 小图。
     实时池里的图本身只有 800 宽左右、没有 urlSm，会自动走 url，不受影响。 */
  const SMALL_BG_BREAKPOINT = 820;
  const srcOf = it => (window.innerWidth <= SMALL_BG_BREAKPOINT && it.urlSm) ? it.urlSm : it.url;

  // 由 refresh_bg.py 生成的实时图（bg-realtime.js 注入），file:// 打开也兼容
  let realtimeBg = Array.isArray(window.REALTIME_BG) ? window.REALTIME_BG : [];

  /* 设置页的「换一批」把结果写进 bg-live-pool，这里优先用它。
     否则用户刚在设置页换完图，一回到首页还是旧的，很怪。 */
  (function readLivePool() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("bg-live-pool") || "null"); } catch { saved = null; }
    if (!saved || !Array.isArray(saved.items) || !saved.items.length) return;
    /* 超过 24 小时就当过期，回到默认池子，免得一直显示很旧的图 */
    if (saved.ts && Date.now() - saved.ts > 24 * 3600 * 1000) return;
    realtimeBg = saved.items.concat(realtimeBg);
  })();

  // 「只看实时」开关：默认关，记忆在 localStorage
  let rtOnly = false;
  try { rtOnly = localStorage.getItem("bg-rt-only") === "1"; } catch {}

  /* 「背景自动轮换」：默认开。只有明确存了 "0" 才算关掉，
     这样老用户没设过这个值的时候行为不变。 */
  let rotate = true;
  try { rotate = localStorage.getItem("bg-rotate") !== "0"; } catch {}

  /* 设置页里的背景选项：图片 / 纯色、纯色值、从第几张开始
   *
   * 默认走纯色，不加载任何图片。
   * 原因不只是省流量——背景图有一路是从 Pixiv 镜像实时拉的，
   * 那些图没人审过，碰上 R18 就是事故。纯色是唯一能保证的内容安全默认值。
   * 想看图的可以在设置页自己切回来，那是本人明确的选择。 */
  let bgMode = "solid";
  let bgColor = "";
  let startIndex = 0;
  try {
    /* 只有明确存了 "image" 才走图片；没存过、存了脏值，一律纯色 */
    bgMode = localStorage.getItem("bg-mode") === "image" ? "image" : "solid";
    const c = localStorage.getItem("bg-color") || "";
    if (/^#[0-9a-f]{6}$/i.test(c)) bgColor = c;
    const i = Number(localStorage.getItem("bg-index"));
    if (Number.isFinite(i) && i >= 0) startIndex = Math.floor(i);
  } catch {}

  /* 没自定义过颜色时按主题给个协调的底色，别让浅色页面配个黑底 */
  function themeSolidColor() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "#0d181c" : "#eafaf5";
  }
  if (!bgColor) bgColor = themeSolidColor();

  const rtToggle = document.getElementById("rt-only");
  if (rtToggle) rtToggle.checked = rtOnly;

  function mergePool(a, b) {
    const seen = new Set();
    const out = [];
    [...a, ...b].forEach(it => {
      if (it && it.url && !seen.has(it.url)) { seen.add(it.url); out.push(it); }
    });
    return out;
  }

  // 按开关状态决定轮播池
  function currentPool() {
    return rtOnly ? mergePool(realtimeBg, []) : mergePool(realtimeBg, LOCAL_BG);
  }

  let pool = currentPool();

  const carousel = document.getElementById("bg-carousel");
  const layers = carousel.querySelectorAll(".bg-layer");
  const creditEl = document.getElementById("bg-credit");
  const refreshBtn = document.getElementById("bg-refresh");

  let cur = 0;          // 当前显示的是池里第几张
  let layerTurn = 0;
  let timer = null;
  let loadToken = 0;    // 重建轮播时自增，用来作废还在路上的旧回调

  function activate(idx) {
    const it = pool[idx];
    const layer = layers[layerTurn % 2];
    layer.style.backgroundImage = 'url("' + srcOf(it) + '")';
    layer.classList.remove("kb");
    void layer.offsetWidth; // 强制重排，重启 kenburns 动画
    layer.classList.add("active", "kb");
    layers[(layerTurn + 1) % 2].classList.remove("active");
    if (creditEl) creditEl.textContent = it.credit || "";
    layerTurn++;
  }

  /* 按需加载：一次只取「要显示的那张」，显示成功后再预取下一张。
     以前是开局把整个池子（十几张、几十 MB）全部 Image() 拉下来，
     手机流量用户会被直接劝退。 */
  function loadImage(url) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    });
  }

  function prefetchNext() {
    if (pool.length < 2) return;
    const img = new Image();
    img.src = srcOf(pool[(cur + 1) % pool.length]);   // 丢给浏览器缓存，轮到时基本秒开
  }

  async function showAt(idx) {
    const token = ++loadToken;
    const n = pool.length;
    for (let k = 0; k < n; k++) {          // 坏图自动顺延到下一张
      const i = (idx + k) % n;
      const ok = await loadImage(srcOf(pool[i]));
      if (token !== loadToken) return;      // 期间被 restartCarousel 作废了
      if (ok) {
        cur = i;
        carousel.classList.add("ready");
        activate(i);
        startTimer();
        prefetchNext();
        return;
      }
    }
    /* 整池都加载失败：保持渐变底，不报错 */
  }

  function startTimer() {
    /* rotate 关掉时只留一张图不动；reduceMotion 是系统的「减少动态效果」偏好 */
    if (timer || reduceMotion || !rotate || pool.length < 2) return;
    timer = setInterval(() => {
      showAt((cur + 1) % pool.length);
    }, 8000);
  }

  // 按当前开关状态重建轮播
  function restartCarousel() {
    cur = 0; layerTurn = 0;
    loadToken++;                            // 作废在途回调
    if (timer) { clearInterval(timer); timer = null; }

    /* 纯色模式：不读图，整个轮播层涂成用户选的颜色。
       必须加 .ready —— #bg-carousel 默认 opacity:0，不亮出来就只能看见
       body 的渐变底，等于纯色设置白设。 */
    if (bgMode === "solid") {
      layers.forEach(l => { l.classList.remove("active", "kb"); l.style.backgroundImage = ""; });
      carousel.style.backgroundColor = bgColor;
      carousel.classList.add("ready");
      if (creditEl) creditEl.textContent = "纯色背景 " + bgColor.toUpperCase();
      return;
    }
    carousel.style.backgroundColor = "";

    pool = currentPool();
    if (pool.length === 0) {
      carousel.classList.remove("ready");
      layers.forEach(l => { l.classList.remove("active", "kb"); l.style.backgroundImage = ""; });
      if (creditEl) creditEl.textContent = rtOnly ? "暂无实时图，运行 refresh_bg.py 或点「换一批」" : "";
      return;
    }

    /* 从设置页选中的那张开始，越界就取模 */
    showAt(pool.length ? (startIndex % pool.length) : 0);
  }

  // 开关事件
  if (rtToggle) {
    rtToggle.addEventListener("change", () => {
      rtOnly = rtToggle.checked;
      try { localStorage.setItem("bg-rt-only", rtOnly ? "1" : "0"); } catch {}
      restartCarousel();
    });
  }

  /* 在设置页改了背景选项，回到首页时不用刷新也能跟上。
     storage 事件只在**其他标签页**改动时触发，正好符合这个场景。 */
  window.addEventListener("storage", e => {
    if (e.key === "bg-rt-only") {
      rtOnly = e.newValue === "1";
      if (rtToggle) rtToggle.checked = rtOnly;
      restartCarousel();
    } else if (e.key === "bg-rotate") {
      rotate = e.newValue !== "0";
      restartCarousel();
    } else if (e.key === "bg-mode") {
      bgMode = e.newValue === "solid" ? "solid" : "image";
      restartCarousel();
    } else if (e.key === "bg-color") {
      const c = e.newValue || "";
      if (/^#[0-9a-f]{6}$/i.test(c)) bgColor = c;
      if (bgMode === "solid") restartCarousel();
    } else if (e.key === "bg-index") {
      const i = Number(e.newValue);
      if (Number.isFinite(i) && i >= 0) {
        startIndex = Math.floor(i);
        /* 只换一张，不用重建整个轮播 */
        if (bgMode === "image" && pool.length) {
          if (timer) { clearInterval(timer); timer = null; }
          showAt(startIndex % pool.length);
        }
      }
    }
  });

  /* ================= 实时换一批 ================= */
  // 浏览器直连 lolicon（服务端已验证可用；浏览器端受 CORS 影响，失败则自动降级）
  async function fetchLive() {
    const url = "https://api.lolicon.app/setu/v2?r18=0&num=6&size=regular&excludeAI=1&tag="
      + encodeURIComponent("流萤");
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (j.error || !Array.isArray(j.data)) throw new Error("API error");
      return j.data.map(d => ({
        url: (d.urls && (d.urls.regular || d.urls.original)) || "",
        credit: "实时 © " + (d.author || "Pixiv") + "（" + d.pid + "）",
      })).filter(it => it.url);
    } catch {
      return [];
    } finally {
      clearTimeout(t);
    }
  }

  // 重新加载 refresh_bg.py 生成的 bg-realtime.js（带时间戳防缓存）
  function loadRealtimeFile() {
    return new Promise(resolve => {
      const s = document.createElement("script");
      s.src = "bg-realtime.js?t=" + Date.now();
      s.onload = () => resolve(Array.isArray(window.REALTIME_BG) ? window.REALTIME_BG : []);
      s.onerror = () => resolve([]);
      document.head.appendChild(s);
    });
  }

  async function refreshBackgrounds() {
    if (refreshBtn) {
      refreshBtn.disabled = true;
      refreshBtn.textContent = "刷新中…";
    }
    let items = await fetchLive();                    // 1) 浏览器直连尝试
    const fileItems = await loadRealtimeFile();       // 2) 重读刷新脚本产物
    if (items.length === 0) items = fileItems;
    else if (fileItems.length > 0) items = items.concat(fileItems);

    if (items.length > 0) {
      realtimeBg = items;
      restartCarousel();
      if (creditEl) creditEl.textContent = "已刷新 ✓";
      setTimeout(() => {
        if (creditEl && pool[cur]) creditEl.textContent = pool[cur].credit || "";
      }, 1800);
    } else if (creditEl) {
      creditEl.textContent = rtOnly
        ? "实时源不可用，请运行 refresh_bg.py 获取实时图"
        : "实时源不可用，继续使用本地图";
    }
    if (refreshBtn) {
      refreshBtn.disabled = false;
      refreshBtn.textContent = "🔄 换一批";
    }
  }

  if (refreshBtn) refreshBtn.addEventListener("click", refreshBackgrounds);

  /* ================= 背景粒子：樱花 + 萤火虫 ================= */
  const canvas = document.getElementById("fx-canvas");
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, petals = [], fireflies = [];
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function rand(min, max) { return Math.random() * (max - min) + min; }

  function spawnPetals() {
    const count = Math.min(42, Math.floor(W / 26));
    petals = Array.from({ length: count }, () => ({
      x: rand(-40, W + 40),
      y: rand(-H, H),
      size: rand(6, 13),
      speedY: rand(0.5, 1.6),
      sway: rand(0.4, 1.2),
      phase: rand(0, Math.PI * 2),
      rot: rand(0, Math.PI * 2),
      rotSpeed: rand(-0.02, 0.02),
      alpha: rand(0.45, 0.85),
      hue: Math.random() > 0.35 ? 335 : 265,
    }));
  }

  function spawnFireflies() {
    const count = Math.min(18, Math.floor(W / 70));
    fireflies = Array.from({ length: count }, () => ({
      x: rand(0, W),
      y: rand(0, H),
      r: rand(1.6, 3.4),
      vx: rand(-0.25, 0.25),
      vy: rand(-0.2, 0.2),
      pulse: rand(0, Math.PI * 2),
      pulseSpeed: rand(0.015, 0.04),
    }));
  }

  function drawPetal(p) {
    p.y += p.speedY;
    p.phase += 0.012;
    p.rot += p.rotSpeed;
    p.x += Math.sin(p.phase) * p.sway * 0.6;

    if (p.y > H + 30) { p.y = -30; p.x = rand(-40, W + 40); }
    if (p.x < -50) p.x = W + 40;
    if (p.x > W + 50) p.x = -40;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.hue === 335 ? "#ffb3c8" : "#cdb4ff";
    ctx.beginPath();
    ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawFirefly(f) {
    f.x += f.vx;
    f.y += f.vy;
    f.pulse += f.pulseSpeed;
    if (f.x < -10) f.x = W + 10;
    if (f.x > W + 10) f.x = -10;
    if (f.y < -10) f.y = H + 10;
    if (f.y > H + 10) f.y = -10;

    const glow = 0.35 + Math.sin(f.pulse) * 0.25;
    ctx.save();
    ctx.globalAlpha = Math.max(0.12, glow);
    const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 5);
    g.addColorStop(0, "#ffe27a");
    g.addColorStop(1, "rgba(255, 226, 122, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.95;
    ctx.fillStyle = "#fff7c4";
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function tick() {
    ctx.clearRect(0, 0, W, H);
    petals.forEach(drawPetal);
    fireflies.forEach(drawFirefly);
    requestAnimationFrame(tick);
  }

  function initFx() {
    resize();
    spawnPetals();
    spawnFireflies();
    if (!reduceMotion) tick();
  }

  window.addEventListener("resize", () => {
    resize();
    spawnPetals();
    spawnFireflies();
  });

  /* ================= 导航：滚动高亮 + 毛玻璃 ================= */
  const header = document.getElementById("site-header");
  const navLinks = document.querySelectorAll(".nav-links a");
  const sections = ["hero", "about", "notice", "schedule", "resources", "projects", "follow", "contact", "survey"].map(id => document.getElementById(id));

  function onScroll() {
    header.classList.toggle("scrolled", window.scrollY > 20);

    const pos = window.scrollY + window.innerHeight * 0.35;
    let current = "hero";
    sections.forEach(sec => {
      if (sec && sec.offsetTop <= pos) current = sec.id;
    });
    navLinks.forEach(a => {
      a.classList.toggle("active", a.getAttribute("href") === "#" + current);
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  /* ================= 移动端菜单 ================= */
  const toggle = document.getElementById("nav-toggle");
  const menu = document.getElementById("nav-links");

  toggle.addEventListener("click", () => {
    const open = menu.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(open));
  });

  menu.addEventListener("click", (e) => {
    if (e.target.tagName === "A") {
      menu.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
    }
  });

  /* ================= 滚动显现 ================= */
  const revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          en.target.classList.add("visible");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(el => io.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add("visible"));
  }

  /* ================= 深色 / 浅色主题切换 ================= */
  (() => {
    const btn = document.getElementById("theme-toggle");
    if (!btn) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");

    function apply(theme, remember) {
      document.documentElement.setAttribute("data-theme", theme);
      btn.textContent = theme === "dark" ? "☀️" : "🌙";
      btn.title = theme === "dark" ? "切换到浅色" : "切换到深色";
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", theme === "dark" ? "#0d181c" : "#fdf2ff");
      if (remember) { try { localStorage.setItem("theme", theme); } catch {} }

      /* 纯色模式下，如果用户没自己挑过颜色，底色跟着主题走 ——
         否则浅色页面配一块深色底，看着像加载失败。 */
      let custom = "";
      try { custom = localStorage.getItem("bg-color") || ""; } catch {}
      if (!custom && bgMode === "solid") {
        bgColor = themeSolidColor();
        restartCarousel();
      }
    }

    // 与 <head> 里的内联脚本保持一致（它已经定过 data-theme 了）
    apply(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light", false);

    btn.addEventListener("click", () => {
      const now = document.documentElement.getAttribute("data-theme");
      apply(now === "dark" ? "light" : "dark", true);
    });

    // 用户没手动选过时，跟随系统切换
    const onSystemChange = e => {
      let saved = null;
      try { saved = localStorage.getItem("theme"); } catch {}
      if (!saved) apply(e.matches ? "dark" : "light", false);
    };
    if (mq.addEventListener) mq.addEventListener("change", onSystemChange);
    else if (mq.addListener) mq.addListener(onSystemChange);
  })();

  /* ================= 页脚年份 ================= */
  document.getElementById("year").textContent = new Date().getFullYear();

  /* ================= 访客统计 =================
   * 两层来源，前者不通自动退后者：
   *
   * 1) 自建接口 POST /api/count —— 跑在 EdgeOne 边缘节点（见 ./edge-functions/api/count.js）
   *    数据存在 EdgeOne KV 里。和站点同一个网络，响应是毫秒级，
   *    而且不再依赖任何第三方公益服务。
   *    没绑定 KV 时它返回 503，会自动走第 2 层。
   *
   * 2) Vercount（https://vercount.one）—— 不蒜子的开源替代（不蒜子已停服，原站 502）。
   *    ⚠️ 刻意**不用它的官方脚本**：它把请求超时**硬编码成 5 秒**，
   *    而它的接口从国内访问实测要 1.4~5.3 秒（走 Cloudflare 海外边缘，
   *    实测落在阿姆斯特丹 AMS），经常刚好被 abort，数字就永远填不上。
   *    接口：POST https://events.vercount.one/api/v2/log
   *          body { url, isNewUv } → { status:"success", data:{ site_uv, site_pv } }
   *
   * 两层都自己发请求，所以超时统一放宽到 12 秒；
   * 拿到的数值缓存进 localStorage，回访时先秒显缓存再后台刷新。
   * UV 用 cookie 去重（cookie 名沿用 Vercount 的，换后端也不会重复计数）。 */
  (() => {
    const uvEl = document.getElementById("vercount_value_site_uv");
    const pvEl = document.getElementById("vercount_value_site_pv");
    const line = document.getElementById("vc-line");
    const fb = document.getElementById("vc-fallback");
    if (!uvEl && !pvEl) return;

    const SELF_API = "/api/count";                               // 自建，优先
    const FALLBACK_API = "https://events.vercount.one/api/v2/log"; // 第三方，兜底
    const CACHE_KEY = "visitorCountData";   // 与 Vercount 官方脚本同名，便于互通
    const TIMEOUT = 12000;

    const fmtNum = n => Number(n).toLocaleString("zh-CN");

    function paint(data) {
      if (!data) return false;
      const uv = Number(data.site_uv);
      const pv = Number(data.site_pv);
      if (!Number.isFinite(uv) && !Number.isFinite(pv)) return false;
      if (uvEl) uvEl.textContent = fmtNum(Number.isFinite(uv) ? uv : 0);
      if (pvEl) pvEl.textContent = fmtNum(Number.isFinite(pv) ? pv : 0);
      if (line) line.hidden = false;
      if (fb) fb.hidden = true;
      return true;
    }

    const readCache = () => {
      try {
        const s = localStorage.getItem(CACHE_KEY);
        return s ? JSON.parse(s) : null;
      } catch { return null; }
    };
    const writeCache = d => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)); } catch {} };

    /* 与官方脚本同样的 cookie 名，保证 UV 去重口径一致 */
    function isNewUv() {
      const name = "vercount_uv_" + (location.host || "unknown-host").replace(/[^a-zA-Z0-9_-]/g, "_");
      if (document.cookie.split("; ").some(c => c.startsWith(name + "="))) return false;
      const exp = new Date(Date.now() + 31536000000).toUTCString();
      document.cookie = name + "=1; path=/; expires=" + exp + "; samesite=lax";
      return true;
    }

    /* 统一的 POST-JSON 封装：超时自己控制，失败一律返回 null（不抛） */
    async function postJson(url, body) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        if (!r.ok) return null;
        return await r.json();
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }

    const isNum = v => Number.isFinite(Number(v));

    async function fetchCount() {
      const isNew = isNewUv();   // 有副作用（写 cookie），两条路只用同一个判断结果

      // 1) 自建接口（毫秒级）。没绑 KV 时返回 503 → postJson 拿到 null → 落到下一层
      const self = await postJson(SELF_API, { url: location.href, isNewUv: isNew });
      if (self && (isNum(self.site_pv) || isNum(self.site_uv))) {
        return { site_pv: Number(self.site_pv) || 0, site_uv: Number(self.site_uv) || 0 };
      }

      // 2) Vercount 兜底
      const fbJson = await postJson(FALLBACK_API, { url: location.href, isNewUv: isNew });
      if (fbJson && fbJson.data && (isNum(fbJson.data.site_pv) || isNum(fbJson.data.site_uv))) {
        return fbJson.data;
      }

      return null;
    }

    /* 页面里是否已经有一个真实数字（构建时烤进去的，或上一次渲染留下的） */
    const hasNumber = el => !!(el && el.textContent && el.textContent.trim() !== "···");

    function fail() {
      // 已经有数字就保留，不要退化成「加载失败」——那个数字仍然是有意义的
      if (hasNumber(uvEl) || hasNumber(pvEl)) return;
      if (line) line.hidden = true;
      if (fb) fb.hidden = false;
    }

    // 已经有数字（localStorage 缓存 或 构建时烤进 HTML）：先显示，再后台刷新
    const cached = readCache();
    const painted = cached && paint(cached);
    if (painted || hasNumber(uvEl) || hasNumber(pvEl)) {
      fetchCount().then(d => { if (d) { paint(d); writeCache(d); } }).catch(() => {});
      return;
    }

    // 首次且没有任何数字：等接口返回
    fetchCount()
      .then(d => { if (d && paint(d)) writeCache(d); else fail(); })
      .catch(fail);
  })();

  restartCarousel();
  initFx();
  onScroll();
})();
