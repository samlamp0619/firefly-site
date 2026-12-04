/* 设置页：账号 / 外观 / 背景
 * ============================================================
 * 账号的登录状态由 auth.js 统一管理，这里只管表单交互，
 * 登录成功后调 window.DSH_AUTH.apply(user) 把状态同步到全站。
 *
 * 外观和背景都存在 localStorage，key 和首页 main.js 保持一致：
 *   theme        "dark" | "light"，没有这个 key = 跟随系统
 *   bg-rt-only   "1" | "0"
 *   bg-live-pool 设置页「换一批」拉到的实时图，首页会优先用它
 * ============================================================
 */
(() => {
  "use strict";

  /* ---------- 小工具 ---------- */

  function $(id) { return document.getElementById(id); }

  function api(path, opt) {
    return fetch(path, Object.assign({ credentials: "same-origin", cache: "no-store" }, opt))
      .then(async res => {
        let data = {};
        try { data = await res.json(); } catch { /* 忽略 */ }
        if (!res.ok || data.ok === false) {
          const err = new Error(data.error || "请求失败（" + res.status + "）");
          err.data = data;
          throw err;
        }
        return data;
      });
  }

  function ls(key, val) {
    try {
      if (val === undefined) return localStorage.getItem(key);
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, val);
    } catch { /* 隐私模式下会抛，忽略 */ }
    return null;
  }

  function setMsg(text, kind) {
    const el = $("acct-msg");
    if (!el) return;
    el.textContent = text || "";
    el.className = "auth-msg" + (kind ? " is-" + kind : "");
  }

  /* ============================================================
     一、账号
     ============================================================ */

  let mode = "login";        // login | register
  let busy = false;

  const next = new URLSearchParams(location.search).get("next") || "";

  function applyMode(m) {
    mode = m;

    /* 早退：元素缺失时直接返回，别在事件里抛异常导致按钮看起来没反应 */
    const tabs = Array.from(document.querySelectorAll(".auth-tab"));
    const accountLabel = $("acct-account-label");
    const accountInput = $("acct-account");
    const qqField = $("acct-qq-field");
    const passwordLabel = $("acct-password-label");
    const passwordInput = $("acct-password");
    const submit = $("acct-submit");
    if (!accountInput || !submit) return;

    tabs.forEach(t => {
      const on = t.dataset.mode === m;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });

    const isReg = m === "register";
    if (accountLabel) accountLabel.textContent = isReg ? "用户名" : "用户名";
    accountInput.autocomplete = isReg ? "nickname" : "username";
    accountInput.placeholder = isReg ? "2~20 个字，注册后不能改" : "注册时填的用户名";
    if (qqField) qqField.hidden = !isReg;
    if (passwordLabel) {
      passwordLabel.innerHTML = isReg
        ? '密码<span class="auth-hint">至少 8 位，忘了只能找站主重置</span>'
        : "密码";
    }
    if (passwordInput) passwordInput.autocomplete = isReg ? "new-password" : "current-password";
    submit.textContent = isReg ? "注册账号" : "登录账号";
    setMsg("");
  }

  function showLoggedOut() {
    const forms = $("acct-forms");
    const view = $("acct-view");
    const sub = $("acct-sub");
    if (forms) forms.hidden = false;
    if (view) view.hidden = true;
    if (sub) sub.textContent = "未登录";
    applyMode(mode);
  }

  function showLoggedIn(user) {
    const forms = $("acct-forms");
    const view = $("acct-view");
    const sub = $("acct-sub");
    if (forms) forms.hidden = true;
    if (view) view.hidden = false;
    if (sub) sub.textContent = "已登录";
    if ($("acct-name")) $("acct-name").textContent = user.username || "—";
    if ($("acct-sid")) $("acct-sid").textContent = user.sid || "—";
    if ($("acct-user-qq")) $("acct-user-qq").textContent = user.qq || "—";
  }

  function syncAccount(user) {
    if (user) showLoggedIn(user); else showLoggedOut();
  }

  /* 登录 / 注册提交 */
  async function onSubmit(e) {
    e.preventDefault();
    if (busy) return;

    const accountInput = $("acct-account");
    const passwordInput = $("acct-password");
    const submit = $("acct-submit");
    if (!accountInput || !passwordInput || !submit) return;

    const account = (accountInput.value || "").trim();
    const password = passwordInput.value || "";

    if (!account) return setMsg(mode === "register" ? "填个用户名" : "填用户名", "err");
    if (!password) return setMsg("填密码", "err");

    busy = true;
    submit.disabled = true;

    try {
      if (mode === "register") {
        const qq = (($("acct-qq") || {}).value || "").trim();
        if (!/^\d{5,12}$/.test(qq)) throw new Error("QQ 号填 5~12 位数字");
        setMsg("正在注册，大约需要几秒，别关页面…", "wait");

        const data = await api("/api/auth-register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: account, qq, password }),
        });

        if (window.DSH_AUTH) window.DSH_AUTH.apply(data);
        syncAccount(data);
        setMsg("注册成功，SID " + data.sid, "ok");
        passwordInput.value = "";
        goNext();
      } else {
        setMsg("正在登录…", "wait");

        const data = await api("/api/auth-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ account, password }),
        });

        if (window.DSH_AUTH) window.DSH_AUTH.apply(data);
        syncAccount(data);
        setMsg("登录成功", "ok");
        passwordInput.value = "";
        goNext();
      }
    } catch (err) {
      setMsg(err && err.message ? err.message : "操作失败", "err");
    } finally {
      busy = false;
      submit.disabled = false;
    }
  }

  /* 从别的页面点「登录」跳过来时，成功后就送回去 */
  function goNext() {
    if (!next || next === "settings.html") return;
    setTimeout(() => { location.href = next; }, 700);
  }

  /* 退出 */
  async function onLogout() {
    const btn = $("acct-logout");
    if (btn) btn.disabled = true;
    try {
      await api("/api/auth-logout", { method: "POST" });
    } catch { /* 就算接口失败也把界面切回去 */ }
    if (window.DSH_AUTH) window.DSH_AUTH.apply(null);
    syncAccount(null);
    setMsg("已退出登录", "ok");
    if (btn) btn.disabled = false;
  }

  /* 绑定 */
  Array.from(document.querySelectorAll(".auth-tab")).forEach(t => {
    t.addEventListener("click", () => applyMode(t.dataset.mode));
  });
  const form = $("acct-form");
  if (form) form.addEventListener("submit", onSubmit);
  const logoutBtn = $("acct-logout");
  if (logoutBtn) logoutBtn.addEventListener("click", onLogout);

  /* ============================================================
     二、外观
     ============================================================ */

  const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(theme, remember) {
    document.documentElement.setAttribute("data-theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0d181c" : "#fdf2ff");
    if (remember) ls("theme", theme);
    renderThemeControls();
  }

  function renderThemeControls() {
    const auto = ls("theme") === null;

    /* 高亮的是「当前实际显示的主题」，不管它是系统给的还是手动钉的。
       按钮永远可点：点了就切过去并顺手关掉自动。 */
    Array.from(document.querySelectorAll("#theme-seg button")).forEach(b => {
      b.classList.toggle("is-active", b.dataset.themeValue === currentTheme());
    });

    const sw = $("theme-auto");
    if (sw) sw.setAttribute("aria-checked", auto ? "true" : "false");
  }

  Array.from(document.querySelectorAll("#theme-seg button")).forEach(b => {
    b.addEventListener("click", () => applyTheme(b.dataset.themeValue, true));
  });

  const autoSw = $("theme-auto");
  if (autoSw) {
    autoSw.addEventListener("click", () => {
      const auto = ls("theme") === null;
      if (auto) {
        /* 从自动切手动：把当前实际显示的主题钉住 */
        applyTheme(currentTheme(), true);
      } else {
        /* 从手动切回自动：清掉记忆，立刻按系统走 */
        ls("theme", null);
        applyTheme(mq && mq.matches ? "dark" : "light", false);
      }
    });
  }

  /* 自动模式下跟随系统变化 */
  if (mq) {
    const onSystem = e => { if (ls("theme") === null) applyTheme(e.matches ? "dark" : "light", false); };
    if (mq.addEventListener) mq.addEventListener("change", onSystem);
    else if (mq.addListener) mq.addListener(onSystem);
  }

  /* ============================================================
     三、背景
     ============================================================ */

  const RT_KEY = "bg-rt-only";
  const ROTATE_KEY = "bg-rotate";
  const POOL_KEY = "bg-live-pool";

  const rtSw = $("bg-rt-only");
  if (rtSw) {
    rtSw.setAttribute("aria-checked", ls(RT_KEY) === "1" ? "true" : "false");
    rtSw.addEventListener("click", () => {
      const now = rtSw.getAttribute("aria-checked") === "true";
      const nextVal = !now;
      rtSw.setAttribute("aria-checked", nextVal ? "true" : "false");
      ls(RT_KEY, nextVal ? "1" : "0");
    });
  }

  /* 自动轮换：默认开，只有明确存了 "0" 才算关。
     和 main.js 里的判断保持一致，老用户没设过这个值时行为不变。 */
  const rotateSw = $("bg-rotate");
  if (rotateSw) {
    rotateSw.setAttribute("aria-checked", ls(ROTATE_KEY) === "0" ? "false" : "true");
    rotateSw.addEventListener("click", () => {
      const now = rotateSw.getAttribute("aria-checked") === "true";
      const nextVal = !now;
      rotateSw.setAttribute("aria-checked", nextVal ? "true" : "false");
      ls(ROTATE_KEY, nextVal ? "1" : "0");
      syncPlayer();
    });
  }

  /* ============================================================
     背景播放器 / 预览 / 纯色模式
     ------------------------------------------------------------
     和首页共享三个值：
       bg-index   当前看到第几张（0 开始）
       bg-mode    "image" | "solid"
       bg-color   纯色模式的颜色

     首页会在加载时读它们，也会通过 storage 事件实时跟上。
     ============================================================ */

  const MODE_KEY = "bg-mode";
  const COLOR_KEY = "bg-color";
  const INDEX_KEY = "bg-index";

  /* 设置页能拿到的图池：实时图 + 「换一批」拉到的那批。
     本地兜底图在 main.js 里，设置页不加载它，所以这里只给实时图。 */
  function bgPool() {
    let list = Array.isArray(window.REALTIME_BG) ? window.REALTIME_BG.slice() : [];

    try {
      const saved = JSON.parse(ls(POOL_KEY) || "null");
      if (saved && Array.isArray(saved.items) && saved.items.length) {
        const fresh = !saved.ts || (Date.now() - saved.ts < 24 * 3600 * 1000);
        if (fresh) list = saved.items.concat(list);
      }
    } catch { /* 存的东西坏了就当没有 */ }

    /* 按 url 去重，顺序保持「换一批」在前 */
    const seen = new Set();
    return list.filter(it => {
      if (!it || !it.url || seen.has(it.url)) return false;
      seen.add(it.url);
      return true;
    });
  }

  let pool = bgPool();

  function currentIndex() {
    const raw = Number(ls(INDEX_KEY));
    if (!pool.length) return 0;
    const n = Number.isFinite(raw) ? Math.floor(raw) : 0;
    return ((n % pool.length) + pool.length) % pool.length;
  }

  function isRotating() {
    return ls(ROTATE_KEY) !== "0";
  }

  function bgModeNow() {
    /* 默认纯色：没存过、存了脏值，都按纯色算。
       只有用户明确选过「图片」才加载背景图 —— 实时图里有 Pixiv 来的，
       没人审过，默认不该冒这个险。 */
    return ls(MODE_KEY) === "image" ? "image" : "solid";
  }

  function bgColorNow() {
    const c = ls(COLOR_KEY) || "";
    if (/^#[0-9a-f]{6}$/i.test(c)) return c;
    /* 没自定义时跟首页保持一致：按当前主题给底色 */
    return document.documentElement.getAttribute("data-theme") === "dark" ? "#0d181c" : "#eafaf5";
  }

  /* ---------- 渲染 ---------- */

  function renderPreview() {
    const img = $("bg-preview-img");
    const tip = $("bg-preview-tip");
    if (!img || !tip) return;

    if (bgModeNow() === "solid") {
      img.style.backgroundImage = "none";
      img.style.backgroundColor = bgColorNow();
      img.classList.remove("is-empty");
      tip.textContent = "纯色 " + bgColorNow().toUpperCase();
      return;
    }

    const it = pool[currentIndex()];
    if (!it) {
      img.style.backgroundImage = "none";
      img.style.backgroundColor = "";
      img.classList.add("is-empty");
      tip.textContent = "还没有实时图，点下面的「换一批」拉几张";
      return;
    }

    img.classList.remove("is-empty");
    img.style.backgroundColor = "";
    img.style.backgroundImage = 'url("' + it.url + '")';
    tip.textContent = it.credit || "";
  }

  function renderCount() {
    const el = $("bg-pcount");
    if (!el) return;
    /* 纯色模式没有「第几张」，显示「纯色」比「1 / 8」诚实 */
    if (bgModeNow() === "solid") {
      el.textContent = "纯色";
      return;
    }
    el.textContent = pool.length ? (currentIndex() + 1) + " / " + pool.length : "— / —";
  }

  /* 播放按钮和「自动轮换」开关是同一个状态，两边保持同步 */
  function syncPlayer() {
    const play = $("bg-play");
    if (play) {
      const on = isRotating();
      play.textContent = on ? "⏸" : "▶";
      play.title = on ? "暂停轮换" : "继续轮换";
      play.setAttribute("aria-label", play.title);
      play.classList.toggle("is-paused", !on);
    }

    /* 纯色模式下没有「第几张」，整套播放控件跟着禁用；
       图池不到两张时前后切换也没意义。 */
    const solid = bgModeNow() === "solid";

    const rot = $("bg-rotate");
    if (rot) {
      rot.setAttribute("aria-checked", isRotating() ? "true" : "false");
      rot.disabled = solid;
    }

    ["bg-prev", "bg-next"].forEach(id => {
      const b = $(id);
      if (b) b.disabled = solid || pool.length < 2;
    });
    if (play) play.disabled = solid;
  }

  function renderAll() {
    /* 模式分段控件 */
    Array.from(document.querySelectorAll("#bg-mode-seg button")).forEach(b => {
      b.classList.toggle("is-active", b.dataset.bgMode === bgModeNow());
    });

    const row = $("bg-color-row");
    if (row) row.hidden = bgModeNow() !== "solid";

    const picker = $("bg-color");
    if (picker) picker.value = bgColorNow();
    const hex = $("bg-color-hex");
    if (hex) hex.textContent = bgColorNow().toUpperCase();

    renderPreview();
    renderCount();
    syncPlayer();
    renderCredit();
  }

  /* ---------- 交互 ---------- */

  function step(delta) {
    if (pool.length < 2) return;
    const next = currentIndex() + delta;
    ls(INDEX_KEY, String(((next % pool.length) + pool.length) % pool.length));
    /* 手动切了就停下，否则切完 8 秒又被自动换走，很别扭 */
    ls(ROTATE_KEY, "0");
    renderAll();
  }

  const prevBtn = $("bg-prev");
  if (prevBtn) prevBtn.addEventListener("click", () => step(-1));

  const nextBtn = $("bg-next");
  if (nextBtn) nextBtn.addEventListener("click", () => step(1));

  const playBtn = $("bg-play");
  if (playBtn) {
    playBtn.addEventListener("click", () => {
      ls(ROTATE_KEY, isRotating() ? "0" : "1");
      syncPlayer();
    });
  }

  Array.from(document.querySelectorAll("#bg-mode-seg button")).forEach(b => {
    b.addEventListener("click", () => {
      ls(MODE_KEY, b.dataset.bgMode);
      renderAll();
    });
  });

  const picker = $("bg-color");
  if (picker) {
    /* input 事件在拖动调色盘时连续触发，实时预览；change 负责落盘 */
    picker.addEventListener("input", () => {
      ls(COLOR_KEY, picker.value);
      const hex = $("bg-color-hex");
      if (hex) hex.textContent = picker.value.toUpperCase();
      renderPreview();
    });
    picker.addEventListener("change", () => {
      ls(COLOR_KEY, picker.value);
      renderPreview();
    });
  }

  /* 从别的标签页改了这些值，设置页这边也跟着刷新预览 */
  window.addEventListener("storage", e => {
    if (["bg-index", "bg-mode", "bg-color", "bg-rotate", "bg-rt-only"].indexOf(e.key) >= 0) {
      pool = bgPool();
      renderAll();
    }
  });

  renderAll();

  /* 显示当前实时池的来源 */
  function renderCredit() {
    const el = $("bg-credit");
    if (!el) return;
    let pool = null;
    try { pool = JSON.parse(ls(POOL_KEY) || "null"); } catch { pool = null; }
    if (pool && Array.isArray(pool.items) && pool.items.length) {
      const when = pool.ts ? new Date(pool.ts) : null;
      const ago = when ? Math.max(0, Math.round((Date.now() - when.getTime()) / 60000)) : null;
      el.textContent = "实时图 " + pool.items.length + " 张" + (ago === null ? "" : "（" + (ago < 1 ? "刚刚" : ago + " 分钟前") + "）");
    } else {
      el.textContent = bgModeNow() === "solid" ? "纯色模式，没有图" : "还在用本地图";
    }
  }

  /* 换一批：浏览器直连 lolicon，结果存起来给首页用 */
  async function fetchLive() {
    const url = "https://api.lolicon.app/setu/v2?r18=0&num=6&size=regular&excludeAI=1&tag="
      + encodeURIComponent("流萤");
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (j.error || !Array.isArray(j.data)) throw new Error("接口返回异常");
      return j.data.map(d => ({
        url: (d.urls && (d.urls.regular || d.urls.original)) || "",
        credit: "实时 © " + (d.author || "Pixiv") + "（" + d.pid + "）",
      })).filter(it => it.url);
    } finally {
      clearTimeout(t);
    }
  }

  const refreshBtn = $("bg-refresh");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => {
      refreshBtn.disabled = true;
      const old = refreshBtn.textContent;
      refreshBtn.textContent = "拉取中…";
      const credit = $("bg-credit");
      try {
        const items = await fetchLive();
        if (!items.length) throw new Error("这次没拉到，稍后再试");
        ls(POOL_KEY, JSON.stringify({ ts: Date.now(), items }));
        renderCredit();
        if (credit) credit.textContent = "已换 " + items.length + " 张 ✓";
      } catch (err) {
        if (credit) credit.textContent = err && err.message ? err.message : "拉取失败";
      } finally {
        refreshBtn.disabled = false;
        refreshBtn.textContent = old;
      }
    });
  }

  /* ============================================================
     四、初始化
     ============================================================ */

  applyTheme(currentTheme(), false);
  renderThemeControls();
  renderCredit();

  /* 账号状态：auth.js 已经查过一次并广播，这里既订阅也读当前值 */
  document.addEventListener("auth:change", e => {
    syncAccount(e.detail && e.detail.loggedIn ? e.detail : null);
  });

  if (window.__auth && window.__auth.loggedIn) {
    syncAccount(window.__auth);
  } else {
    syncAccount(null);
  }
})();
