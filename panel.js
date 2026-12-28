/* 个人中心侧栏
 * ============================================================
 * 点左下角徽标从右侧滑出一块面板，里面 iframe 加载 profile.html。
 *
 * 为什么用 iframe 而不是把表单抄一份：
 *   账号那块有注册、验证码冷却、密码强度条、头像裁剪、消息、发布，
 *   抄一份就得维护两套，改一处忘一处。iframe 里跑的就是同一个页面。
 *
 * 每次打开都重建 iframe（src 带时间戳），所以永远是页面顶部，
 * 不会接着上次滚到一半的位置。
 * ============================================================ */
(() => {
  "use strict";

  const badge = document.getElementById("sid-badge");
  if (!badge) return;

  const SRC = "profile.html?embed=1";

  let mask = null;
  let panel = null;
  let frame = null;
  let isOpen = false;
  let lastFocus = null;

  /* ---------- 建 DOM ---------- */

  function build() {
    if (panel) return;

    mask = document.createElement("div");
    mask.className = "pp-mask";
    mask.addEventListener("click", close);

    panel = document.createElement("aside");
    panel.className = "pp-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "个人中心");

    const head = document.createElement("header");
    head.className = "pp-head";

    const title = document.createElement("span");
    title.className = "pp-title";
    title.textContent = "个人中心";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pp-close";
    closeBtn.setAttribute("aria-label", "关闭个人中心");
    closeBtn.innerHTML = "&times;";
    closeBtn.addEventListener("click", close);

    head.appendChild(title);
    head.appendChild(closeBtn);

    frame = document.createElement("iframe");
    frame.className = "pp-frame";
    frame.setAttribute("title", "个人中心");
    /* allow-same-origin 是必须的：iframe 里要读写 localStorage 的登录态 */
    frame.setAttribute("sandbox", "allow-same-origin allow-scripts allow-forms allow-popups");

    panel.appendChild(head);
    panel.appendChild(frame);
    document.body.appendChild(mask);
    document.body.appendChild(panel);
  }

  /* ---------- 开关 ---------- */

  function open() {
    build();
    if (isOpen) return;
    isOpen = true;

    lastFocus = document.activeElement;

    /* 每次都给一个新 URL，等于强制重载 —— 打开就停在顶部。
       加 loaded 类才淡入，避免看到白底闪一下。 */
    panel.classList.remove("is-loaded");
    frame.src = SRC + "&t=" + Date.now();
    frame.addEventListener("load", () => panel.classList.add("is-loaded"), { once: true });

    /* 下一帧再加 class，否则 transition 不会触发 */
    requestAnimationFrame(() => {
      mask.classList.add("is-open");
      panel.classList.add("is-open");
    });

    document.body.classList.add("pp-locked");
    const btn = panel.querySelector(".pp-close");
    if (btn) btn.focus();
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    mask.classList.remove("is-open");
    panel.classList.remove("is-open");
    panel.classList.remove("is-loaded");
    document.body.classList.remove("pp-locked");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* ---------- 事件 ---------- */

  document.addEventListener("keydown", e => {
    if (!isOpen) return;
    if (e.key === "Escape") close();
  });

  /* iframe 里登录成功 / 注册成功，发消息出来，外面刷新徽标和红点。
     面板本身不关 —— 用户刚登完，正好接着看自己的资料。 */
  window.addEventListener("message", e => {
    if (e.origin !== location.origin) return;
    const d = e.data || {};
    if (d.type === "profile-auth") {
      if (window.DSH_AUTH && window.DSH_AUTH.refresh) window.DSH_AUTH.refresh();
    } else if (d.type === "profile-close") {
      close();
    }
  });

  /* 窗口变宽变窄时不需要重排，纯 CSS 处理 */

  window.DSH_PANEL = { open, close, get isOpen() { return isOpen; } };

  /* 徽标点击由 auth.js 负责（它本来就在管这个按钮），
     那边会优先调 DSH_PANEL.open()，没有这个对象时退回跳页。 */
})();
