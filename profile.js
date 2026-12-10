/* 个人中心：账号 / 资料 / 头像 / 消息 / 我的发布
 * ============================================================
 * 从 settings.js 拆出来的。设置页现在只管外观和背景，
 * 账号相关的一切都搬到这一页。
 *
 * 登录状态仍由 auth.js 统一管理，这里只管表单交互，
 * 登录成功后调 window.DSH_AUTH.apply(user) 把状态同步到全站。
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

  /* ============================================================
     一、账号
     ============================================================ */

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

  /* 侧栏里用 iframe 加载本页时带 ?embed=1：
     藏掉页面自己的顶栏和页脚，登录成功后也不跳走，改成通知外面刷新徽标。 */
  const EMBED = new URLSearchParams(location.search).get("embed") === "1";
  if (EMBED) document.body.dataset.embed = "1";

  /* profile.html?mode=register / ?mode=reset 可以直接落在对应页签 */
  const initialMode = new URLSearchParams(location.search).get("mode");
  if (initialMode === "register" || initialMode === "reset") mode = initialMode;

  function applyMode(m) {
    mode = m;

    /* 早退：元素缺失时直接返回，别在事件里抛异常导致按钮看起来没反应 */
    const tabs = Array.from(document.querySelectorAll(".auth-tab"));
    const accountField = $("acct-account-field");
    const accountLabel = $("acct-account-label");
    const accountInput = $("acct-account");
    const qqField = $("acct-qq-field");
    const phoneField = $("acct-phone-field");
    const emailField = $("acct-email-field");
    const codeField = $("acct-code-field");
    const passwordLabel = $("acct-password-label");
    const passwordInput = $("acct-password");
    const submit = $("acct-submit");
    const forgotBtn = $("acct-forgot");
    const backBtn = $("acct-back-login");
    if (!accountInput || !submit) return;

    const isReg = m === "register";
    const isReset = m === "reset";

    tabs.forEach(t => {
      /* 重设密码不算一个页签，那会儿两个 tab 都不点亮 */
      const on = !isReset && t.dataset.mode === m;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });

    /* 必填项用红 * 标出来，不再用一行小字解释「这个要填什么」。
       注意用 innerHTML：textContent 会把 <i> 一起清掉。 */
    if (accountLabel) accountLabel.innerHTML = '用户名<i class="auth-req">*</i>';
    accountInput.autocomplete = isReg ? "nickname" : "username";
    accountInput.placeholder = isReg ? "2~20 个字，注册后不能改" : "用户名或邮箱";

    /* 重设密码不需要用户名，改看邮箱 */
    if (accountField) accountField.hidden = isReset;
    if (emailField) emailField.hidden = !(isReg || isReset);
    if (codeField) codeField.hidden = !(isReg || isReset);
    if (qqField) qqField.hidden = !isReg;
    if (phoneField) phoneField.hidden = !isReg;

    if (passwordLabel) {
      passwordLabel.innerHTML = (isReset ? "新密码" : "密码") + '<i class="auth-req">*</i>';
    }
    if (passwordInput) {
      passwordInput.autocomplete = (isReg || isReset) ? "new-password" : "current-password";
    }

    submit.textContent = isReset ? "重设密码" : (isReg ? "注册账号" : "登录账号");
    if (forgotBtn) forgotBtn.hidden = isReset;
    if (backBtn) backBtn.hidden = !isReset;
    setMsg("");
    renderPwMeter();
  }

  /* ---------- 密码强度 + 显隐 ---------- */

  const PW_MIN = 8;   // 和后端 LIMITS.passwordMin 保持一致
  const PW_LABEL = { 1: "太弱", 2: "一般", 3: "不错", 4: "很强" };

  /* 四档。长度和字符种类各占一块，纯数字 / 纯字母压到两档以内，
     三连重复扣一档，常见弱口令直接摁到最低。 */
  function pwScore(pw) {
    if (!pw) return 0;
    let s = 0;
    if (pw.length >= PW_MIN) s += 1;
    if (pw.length >= 12) s += 1;
    if (pw.length >= 16) s += 1;

    const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(re => re.test(pw)).length;
    if (kinds >= 2) s += 1;
    if (kinds >= 3) s += 1;

    if (/^\d+$/.test(pw) || /^[A-Za-z]+$/.test(pw)) s = Math.min(s, 2);
    if (/(.)\1{2,}/.test(pw)) s -= 1;
    if (/^(?:1234567?8?9?|password|qwerty|abc123|111111|000000|admin)/i.test(pw)) s = 1;

    return Math.max(1, Math.min(4, s));
  }

  /* 每次都重新查 DOM：applyMode 在模块顶部就会调到这里，
     那时候下面的常量还没初始化，用模块级 const 会踩 TDZ。 */
  function renderPwMeter() {
    const input = $("acct-password");
    const meter = $("acct-pw-meter");
    const hint = $("acct-pw-hint");
    if (!input || !meter) return;

    const v = input.value || "";
    const wanted = (mode === "register" || mode === "reset");

    if (!wanted || !v) {
      meter.hidden = true;
      return;
    }

    const s = pwScore(v);
    meter.hidden = false;
    meter.setAttribute("data-score", String(s));

    const bars = meter.querySelectorAll(".auth-pw-bars i");
    for (let i = 0; i < bars.length; i++) {
      bars[i].classList.toggle("is-on", i < s);
    }

    if (hint) {
      hint.textContent = v.length < PW_MIN
        ? "还差 " + (PW_MIN - v.length) + " 位"
        : PW_LABEL[s];
    }
  }

  (function bindPasswordUi() {
    const input = $("acct-password");
    const eye = $("acct-pw-eye");
    if (!input) return;

    input.addEventListener("input", renderPwMeter);

    if (eye) {
      eye.addEventListener("click", () => {
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        eye.setAttribute("aria-pressed", show ? "true" : "false");
        eye.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
        eye.title = show ? "隐藏密码" : "显示密码";
        input.focus();
      });
    }

    renderPwMeter();
  })();

  /* ---------- 发邮箱验证码 ---------- */

  let codeTimer = null;

  function startCooldown(btn, original, sec) {
    let left = sec;
    btn.disabled = true;
    btn.textContent = left + " 秒后重发";
    if (codeTimer) clearInterval(codeTimer);
    codeTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(codeTimer);
        codeTimer = null;
        btn.disabled = false;
        btn.textContent = original;
      } else {
        btn.textContent = left + " 秒后重发";
      }
    }, 1000);
  }

  async function onSendCode() {
    const btn = $("acct-send-code");
    const emailEl = $("acct-email");
    if (!btn || !emailEl) return;

    const email = (emailEl.value || "").trim();
    if (!email) return setMsg("先填邮箱，验证码发到那儿", "err");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setMsg("邮箱格式看着不太对", "err");

    const original = "发验证码";
    btn.disabled = true;
    btn.textContent = "发送中…";

    try {
      const r = await api("/api/auth-send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      setMsg("验证码已发到 " + email + "，10 分钟内有效", "ok");
      startCooldown(btn, original, Number(r.cooldown) || 60);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = original;
      setMsg(err && err.message ? err.message : "没发出去，稍后再试", "err");
    }
  }

  /* ---------- 编辑资料 ---------- */

  let editBusy = false;

  function editMsg(text, kind) {
    const el = $("edit-msg");
    if (!el) return;
    el.textContent = text || "";
    el.className = "auth-msg" + (kind ? " is-" + kind : "");
  }

  function openEdit() {
    const form = $("acct-edit-form");
    const toggle = $("acct-edit-toggle");
    const user = (window.DSH_AUTH && window.DSH_AUTH.user) || {};
    if (!form) return;

    const u = $("edit-username");
    const q = $("edit-qq");
    const ph = $("edit-phone");
    const e = $("edit-email");
    if (u) u.value = user.username || "";
    if (q) q.value = user.qq || "";
    if (ph) ph.value = user.phone || "";
    if (e) e.value = user.email || "";

    const codeField = $("edit-code-field");
    if (codeField) codeField.hidden = true;
    const c = $("edit-code");
    if (c) c.value = "";

    editMsg("");
    form.hidden = false;
    if (toggle) toggle.hidden = true;
    if (u) u.focus();
  }

  function closeEdit() {
    const form = $("acct-edit-form");
    const toggle = $("acct-edit-toggle");
    if (form) form.hidden = true;
    if (toggle) toggle.hidden = false;
    editMsg("");
  }

  async function onEditSubmit(e) {
    e.preventDefault();
    if (editBusy) return;

    const user = (window.DSH_AUTH && window.DSH_AUTH.user) || {};
    const username = (($("edit-username") || {}).value || "").trim();
    const qq = (($("edit-qq") || {}).value || "").trim();
    const phone = (($("edit-phone") || {}).value || "").trim();
    const email = (($("edit-email") || {}).value || "").trim();
    const code = (($("edit-code") || {}).value || "").trim();

    /* 只把真正变了的字段发上去 */
    const payload = {};
    if (username !== (user.username || "")) payload.username = username;
    if (qq !== String(user.qq || "")) payload.qq = qq;
    if (phone !== String(user.phone || "")) {
      if (phone && !/^1[3-9]\d{9}$/.test(phone)) {
        editMsg("手机号要填 11 位大陆号码，不填就是清除绑定", "err");
        return;
      }
      payload.phone = phone;
    }
    if (email.toLowerCase() !== String(user.email || "").toLowerCase()) {
      payload.email = email;
      payload.code = code;
    }

    if (!Object.keys(payload).length) {
      editMsg("没改任何东西", "err");
      return;
    }

    editBusy = true;
    const save = $("edit-save");
    if (save) save.disabled = true;
    editMsg("正在保存…", "wait");

    try {
      const r = await api("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const nextUser = Object.assign({}, user, r.user || {});
      if (window.DSH_AUTH) window.DSH_AUTH.apply(nextUser);
      closeEdit();
      syncAccount(nextUser);
      setMsg("资料已更新", "ok");
    } catch (err) {
      editMsg(err && err.message ? err.message : "没保存成，稍后再试", "err");
    } finally {
      editBusy = false;
      if (save) save.disabled = false;
    }
  }

  /* 邮箱一改就露出验证码那一行 */
  function onEditEmailInput() {
    const user = (window.DSH_AUTH && window.DSH_AUTH.user) || {};
    const el = $("edit-email");
    const codeField = $("edit-code-field");
    if (!el || !codeField) return;
    const changed = (el.value || "").trim().toLowerCase() !== String(user.email || "").toLowerCase();
    codeField.hidden = !changed;
  }

  async function onEditSendCode() {
    const btn = $("edit-send-code");
    const email = (($("edit-email") || {}).value || "").trim();
    if (!btn) return;
    if (!email) return editMsg("先填新邮箱", "err");

    const original = "发验证码";
    btn.disabled = true;
    btn.textContent = "发送中…";

    try {
      const r = await api("/api/auth-send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      editMsg("验证码已发到 " + email + "，10 分钟内有效", "ok");
      startCooldown(btn, original, Number(r.cooldown) || 60);
    } catch (err) {
      btn.disabled = false;
      btn.textContent = original;
      editMsg(err && err.message ? err.message : "没发出去，稍后再试", "err");
    }
  }

  /* ---------- 头像 ---------- */

  /* 选完图先弹裁剪框：拖动挪位置、滑块缩放，确定了才上传。
     以前是自动居中裁正方形，构图歪的图只能认命。 */

  const CROP_STAGE = 300;     // 裁剪框边长，和 styles.css 里 .crop-stage 保持一致
  const CROP_OUT = 256;       // 最终头像边长

  let cropState = null;       // { src, url, nw, nh, baseScale, zoom, ox, oy, drag }

  function cropEl() {
    return {
      mask: $("crop-mask"),
      stage: $("crop-stage"),
      img: $("crop-img"),
      range: $("crop-range"),
      zoomVal: $("crop-zoom-val"),
    };
  }

  function renderCrop() {
    const { img, range, zoomVal } = cropEl();
    const st = cropState;
    if (!st || !img) return;

    const scale = st.baseScale * st.zoom;
    const w = st.nw * scale;
    const h = st.nh * scale;

    /* 图必须盖满整个框，所以偏移有上限，拖到头就停住 */
    const maxX = Math.max(0, (w - CROP_STAGE) / 2);
    const maxY = Math.max(0, (h - CROP_STAGE) / 2);
    st.ox = Math.min(maxX, Math.max(-maxX, st.ox));
    st.oy = Math.min(maxY, Math.max(-maxY, st.oy));

    img.style.width = w + "px";
    img.style.height = h + "px";
    img.style.left = ((CROP_STAGE - w) / 2 + st.ox) + "px";
    img.style.top = ((CROP_STAGE - h) / 2 + st.oy) + "px";

    if (range) range.value = String(st.zoom);
    if (zoomVal) zoomVal.textContent = st.zoom.toFixed(1) + "×";
  }

  function openCrop(file) {
    const { mask, img, range } = cropEl();
    if (!mask || !img) return;
    if (!file || !/^image\//.test(file.type || "")) {
      return avatarMsg("选一张图片", "err");
    }

    const url = URL.createObjectURL(file);
    const src = new Image();

    src.onload = () => {
      const nw = src.naturalWidth || 1;
      const nh = src.naturalHeight || 1;

      cropState = {
        src,
        url,
        nw,
        nh,
        /* cover：短边刚好盖满裁剪框，这样框里不会露底 */
        baseScale: Math.max(CROP_STAGE / nw, CROP_STAGE / nh),
        zoom: 1,
        ox: 0,
        oy: 0,
        drag: null,
      };

      img.src = url;
      img.alt = "";
      if (range) range.value = "1";
      mask.hidden = false;
      document.body.style.overflow = "hidden";
      renderCrop();
    };

    src.onerror = () => {
      URL.revokeObjectURL(url);
      avatarMsg("这张图打不开，换一张", "err");
    };

    src.src = url;
  }

  function closeCrop() {
    const { mask, img } = cropEl();
    if (mask) mask.hidden = true;
    if (img) img.removeAttribute("src");
    if (cropState && cropState.url) URL.revokeObjectURL(cropState.url);
    cropState = null;
    document.body.style.overflow = "";
  }

  async function confirmCrop() {
    const st = cropState;
    if (!st) return;

    const okBtn = $("crop-ok");
    if (okBtn) okBtn.disabled = true;

    try {
      const canvas = document.createElement("canvas");
      canvas.width = CROP_OUT;
      canvas.height = CROP_OUT;
      const ctx = canvas.getContext("2d");

      /* 输出画布和裁剪框等比，把框里看到的那块原样搬过去 */
      const k = CROP_OUT / CROP_STAGE;
      const scale = st.baseScale * st.zoom;
      const w = st.nw * scale;
      const h = st.nh * scale;
      const x = (CROP_STAGE - w) / 2 + st.ox;
      const y = (CROP_STAGE - h) / 2 + st.oy;

      ctx.drawImage(st.src, x * k, y * k, w * k, h * k);

      const blob = await new Promise(r => canvas.toBlob(r, "image/webp", 0.9));
      if (!blob) throw new Error("这张图处理不了，换一张");

      const dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = () => reject(new Error("读取图片失败"));
        fr.readAsDataURL(blob);
      });

      closeCrop();
      avatarMsg("正在上传…", "");
      await uploadAvatarData(dataUrl);
    } catch (e) {
      avatarMsg(e && e.message ? e.message : "没换成，稍后再试", "err");
      closeCrop();
    } finally {
      if (okBtn) okBtn.disabled = false;
    }
  }

  async function uploadAvatarData(dataUrl) {
    const r = await api("/api/avatar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: dataUrl }),
    });

    const cur = (window.DSH_AUTH && window.DSH_AUTH.user) || {};
    const nextUser = Object.assign({}, cur, { avatar: r.avatar || "" });
    if (window.DSH_AUTH) window.DSH_AUTH.apply(nextUser);
    renderAvatar(nextUser);
    avatarMsg("换好了", "ok");
    setTimeout(() => avatarMsg(""), 2200);
  }

  function avatarMsg(text, kind) {
    const el = $("acct-avatar-msg");
    if (!el) return;
    el.textContent = text || "";
    el.className = "auth-note" + (kind ? " is-" + kind : "");
  }

  function renderAvatar(user) {
    const img = $("acct-avatar-img");
    const ph = $("acct-avatar-ph");
    const clearBtn = $("acct-avatar-clear");
    const av = (user && user.avatar) || "";

    if (img) {
      if (av) {
        img.src = av;
        img.hidden = false;
      } else {
        img.hidden = true;
        img.removeAttribute("src");
      }
    }
    if (ph) {
      ph.hidden = !!av;
      ph.textContent = (user && user.username ? user.username.slice(0, 1) : "我");
    }
    if (clearBtn) clearBtn.hidden = !av;
  }

  async function onPickAvatar() {
    const input = $("acct-avatar-file");
    if (input) input.click();
  }

  async function onAvatarFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    e.target.value = "";      // 允许连续选同一张
    /* 选完先开裁剪框，确定之后才真的上传 */
    openCrop(file);
  }

  async function onClearAvatar() {
    const btn = $("acct-avatar-clear");
    if (btn) btn.disabled = true;
    try {
      await api("/api/avatar", { method: "DELETE" });
      const cur = (window.DSH_AUTH && window.DSH_AUTH.user) || {};
      const nextUser = Object.assign({}, cur, { avatar: "" });
      if (window.DSH_AUTH) window.DSH_AUTH.apply(nextUser);
      renderAvatar(nextUser);
      avatarMsg("已恢复默认头像", "ok");
      setTimeout(() => avatarMsg(""), 2200);
    } catch (err) {
      avatarMsg(err && err.message ? err.message : "没恢复成，稍后再试", "err");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function showLoggedOut() {
    const forms = $("acct-forms");
    const view = $("acct-view");
    const sub = $("acct-sub");
    if (forms) forms.hidden = false;
    if (view) view.hidden = true;
    if (sub) sub.textContent = "未登录";
    clearMine();
    applyMode(mode);
  }

  /* ---------- 消息 + 我的发布 ---------- */

  function fmtTime(ts) {
    const d = new Date(Number(ts) || 0);
    const p = n => String(n).padStart(2, "0");
    return (d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function escHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function noticeAvatar(n) {
    if (n.avatar) return '<img class="notice-avatar" src="' + escHtml(n.avatar) + '" alt="" />';
    return '<span class="notice-avatar">' + escHtml(String(n.fromName || "?").slice(0, 1)) + '</span>';
  }

  function renderNotices(data) {
    const list = $("notice-list");
    const empty = $("notices-empty");
    const readAll = $("notices-read-all");
    if (!list) return;

    const items = (data && data.items) || [];
    list.innerHTML = items.map(n => {
      const act = n.kind === "comment" ? " 评论了你的帖子" : " 赞了你的帖子";
      const sub = n.kind === "comment"
        ? String(n.body || "")
        : (String(n.postBody || "").slice(0, 40) || "你的帖子");
      return '<li class="notice-item' + (n.read ? "" : " is-unread") + '">' +
          noticeAvatar(n) +
          '<div class="notice-body">' +
            '<div class="notice-line"><b>' + escHtml(n.fromName) + '</b>' + act + '</div>' +
            '<div class="notice-sub">' + escHtml(sub) + '</div>' +
          '</div>' +
          '<time class="notice-time">' + fmtTime(n.ts) + '</time>' +
        '</li>';
    }).join("");

    if (empty) empty.hidden = items.length > 0;
    if (readAll) readAll.hidden = !(data && Number(data.unread) > 0);
  }

  function renderMyPosts(data) {
    const list = $("my-post-list");
    const empty = $("my-posts-empty");
    const count = $("my-posts-count");
    if (!list) return;

    const items = (data && data.posts) || [];
    list.innerHTML = items.map(p => {
      const blocked = p.status === "blocked";
      const pending = p.status === "pending";
      const label = blocked ? "被拦下" : (pending ? "审核中" : "");
      const cls = blocked ? " is-blocked" : (pending ? " is-pending" : "");
      return '<li class="mypost-item">' +
          '<div class="mypost-main">' +
            '<div class="mypost-text">' + escHtml(String(p.body || "").slice(0, 120)) + '</div>' +
            '<div class="mypost-meta">' +
              '<span>' + fmtTime(p.ts) + '</span>' +
              '<span>赞 ' + (Number(p.likeCount) || 0) + '</span>' +
              '<span>评论 ' + (Number(p.commentCount) || 0) + '</span>' +
              (p.reviewReason ? '<span>' + escHtml(p.reviewReason) + '</span>' : '') +
            '</div>' +
          '</div>' +
          (label ? '<span class="mypost-status' + cls + '">' + label + '</span>' : '') +
        '</li>';
    }).join("");

    if (empty) empty.hidden = items.length > 0;
    if (count) count.textContent = items.length ? "共 " + items.length + " 条" : "";
  }

  async function loadMine() {
    const [n, p] = await Promise.all([
      api("/api/notices").catch(() => null),
      api("/api/my-posts").catch(() => null),
    ]);
    if (n) renderNotices(n);
    if (p) renderMyPosts(p);
    if (n && window.DSH_AUTH && window.DSH_AUTH.notices) {
      window.DSH_AUTH.notices.set(Number(n.unread) || 0);
    }
  }

  function clearMine() {
    const list = $("notice-list");
    const plist = $("my-post-list");
    if (list) list.innerHTML = "";
    if (plist) plist.innerHTML = "";
    const ne = $("notices-empty");
    const pe = $("my-posts-empty");
    if (ne) ne.hidden = false;
    if (pe) pe.hidden = false;
    const ra = $("notices-read-all");
    if (ra) ra.hidden = true;
    const c = $("my-posts-count");
    if (c) c.textContent = "";
  }

  (function bindReadAll() {
    const btn = $("notices-read-all");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await api("/api/notices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ all: true }),
        });
        await loadMine();
      } catch { /* 失败就保持原样，用户还能再点一次 */ }
      btn.disabled = false;
    });
  })();

  function showLoggedIn(user) {
    const forms = $("acct-forms");
    const view = $("acct-view");
    const sub = $("acct-sub");
    if (forms) forms.hidden = true;
    if (view) view.hidden = false;
    if (sub) sub.textContent = "已登录";

    if ($("acct-nick")) $("acct-nick").textContent = user.username || "—";
    if ($("acct-verified-tag")) $("acct-verified-tag").hidden = !user.verified;
    renderAvatar(user);

    if ($("acct-name")) $("acct-name").textContent = user.username || "—";
    if ($("acct-sid")) $("acct-sid").textContent = user.sid || "—";
    if ($("acct-user-email")) $("acct-user-email").textContent = user.email || "—";
    if ($("acct-user-qq")) $("acct-user-qq").textContent = user.qq || "—";
    if ($("acct-user-phone")) $("acct-user-phone").textContent = user.phone || "—";

    /* 消息和发布列表是后加载的，先让页面出来再填 */
    loadMine();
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
      if (mode === "reset") {
        const email = (($("acct-email") || {}).value || "").trim();
        const code = (($("acct-code") || {}).value || "").trim();

        if (!email) throw new Error("填一下注册时用的邮箱");
        if (!/^\d{6}$/.test(code)) throw new Error("验证码是 6 位数字，看看邮件");

        setMsg("正在重设…", "wait");

        const data = await api("/api/auth-reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, code, password }),
        });

        passwordInput.value = "";
        const codeEl = $("acct-code");
        if (codeEl) codeEl.value = "";

        /* 切回登录页签，并把用户名替他填好（邮箱对应的那个） */
        applyMode("login");
        if (data && data.username) {
          accountInput.value = data.username;
          passwordInput.focus();
        }
        setMsg("密码改好了，用新密码登录", "ok");
        return;
      }

      if (mode === "register") {
        const email = (($("acct-email") || {}).value || "").trim();
        const code = (($("acct-code") || {}).value || "").trim();
        const qq = (($("acct-qq") || {}).value || "").trim();
        const phone = (($("acct-phone") || {}).value || "").trim();

        if (!email) throw new Error("填邮箱，验证码要发到那儿");
        if (!/^\d{6}$/.test(code)) throw new Error("验证码是 6 位数字，看看邮件");
        if (qq && !/^\d{5,12}$/.test(qq)) throw new Error("QQ 号填 5~12 位数字，不填也行");
        if (phone && !/^1[3-9]\d{9}$/.test(phone)) throw new Error("手机号填 11 位大陆号码，不填也行");

        setMsg("正在注册，大约需要几秒，别关页面…", "wait");

        const data = await api("/api/auth-register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: account, email, code, password, qq, phone }),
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
    if (EMBED) {
      /* 在侧栏里跑，不跳页：告诉外面刷新徽标和红点就够了 */
      try { parent.postMessage({ type: "profile-auth", loggedIn: true }, location.origin); } catch { /* 跨域就算了 */ }
      return;
    }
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

  const sendBtn = $("acct-send-code");
  if (sendBtn) sendBtn.addEventListener("click", onSendCode);

  const forgotBtn = $("acct-forgot");
  if (forgotBtn) forgotBtn.addEventListener("click", () => applyMode("reset"));
  const backLoginBtn = $("acct-back-login");
  if (backLoginBtn) backLoginBtn.addEventListener("click", () => applyMode("login"));

  const editToggle = $("acct-edit-toggle");
  if (editToggle) editToggle.addEventListener("click", openEdit);
  const editCancel = $("edit-cancel");
  if (editCancel) editCancel.addEventListener("click", closeEdit);
  const editForm = $("acct-edit-form");
  if (editForm) editForm.addEventListener("submit", onEditSubmit);
  const editEmailInput = $("edit-email");
  if (editEmailInput) editEmailInput.addEventListener("input", onEditEmailInput);
  const editSendBtn = $("edit-send-code");
  if (editSendBtn) editSendBtn.addEventListener("click", onEditSendCode);

  const pickBtn = $("acct-avatar-pick");
  if (pickBtn) pickBtn.addEventListener("click", onPickAvatar);
  const clearAvatarBtn = $("acct-avatar-clear");
  if (clearAvatarBtn) clearAvatarBtn.addEventListener("click", onClearAvatar);
  const avatarFile = $("acct-avatar-file");
  if (avatarFile) avatarFile.addEventListener("change", onAvatarFile);

  /* ---------- 裁剪框交互 ---------- */

  (() => {
    const { stage, range, mask } = cropEl();
    if (!stage) return;

    stage.addEventListener("pointerdown", e => {
      const st = cropState;
      if (!st) return;
      st.drag = { x: e.clientX, y: e.clientY, ox: st.ox, oy: st.oy };
      try { stage.setPointerCapture(e.pointerId); } catch { /* 老浏览器不支持就算了 */ }
    });

    stage.addEventListener("pointermove", e => {
      const st = cropState;
      if (!st || !st.drag) return;
      st.ox = st.drag.ox + (e.clientX - st.drag.x);
      st.oy = st.drag.oy + (e.clientY - st.drag.y);
      renderCrop();
    });

    const stopDrag = () => { if (cropState) cropState.drag = null; };
    stage.addEventListener("pointerup", stopDrag);
    stage.addEventListener("pointercancel", stopDrag);

    if (range) {
      range.addEventListener("input", () => {
        const st = cropState;
        if (!st) return;
        st.zoom = Number(range.value) || 1;
        renderCrop();
      });
    }

    const okBtn = $("crop-ok");
    if (okBtn) okBtn.addEventListener("click", confirmCrop);
    const cancelBtn = $("crop-cancel");
    if (cancelBtn) cancelBtn.addEventListener("click", closeCrop);

    /* 点遮罩空白处关掉 */
    if (mask) mask.addEventListener("click", e => { if (e.target === mask) closeCrop(); });

    document.addEventListener("keydown", e => {
      if (e.key === "Escape" && cropState) closeCrop();
    });
  })();

  /* ============================================================
     二、外观
     ============================================================ */

  const mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;


  /* ============================================================
     二、初始化
     ============================================================ */

  /* auth.js 已经查过一次并广播过，这里既订阅也读当前值。
     syncAccount(null) 会走到 showLoggedOut → applyMode(mode)，
     所以不需要再显式调一次 applyMode。 */
  document.addEventListener("auth:change", e => {
    syncAccount(e.detail && e.detail.loggedIn ? e.detail : null);
  });

  if (window.__auth && window.__auth.loggedIn) {
    syncAccount(window.__auth);
  } else {
    syncAccount(null);
  }
})();
