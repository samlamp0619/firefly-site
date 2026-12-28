/* 社区：发帖 / 信息流 / 点赞 / 评论
 * ============================================================
 * 两种用法，同一份代码：
 *   · 独立页面 community.html   —— 完整信息流，可发帖、分页、按最新/最热排序
 *   · 主页 #community 板块      —— 只展示少量「近期热门」，末尾给个入口链接
 *     容器上写 data-preview="3" 就是预览模式。
 *
 * 后端：/api/community-posts（GET / POST / DELETE）
 *       /api/community-like（POST 切换）
 *       /api/community-comments（GET / POST / DELETE）
 *
 * ⚠️ 用户内容一律经过 esc() 再插入 DOM —— 这是 UGC，必须防注入。
 * ============================================================
 */
(() => {
  "use strict";

  /* 功能关闭时只显示「暂未开放」，不加载任何数据、不绑定任何事件。
     开关在 config.js 里，审核通过改一个 false 就恢复了。 */
  if (window.featureOn && !window.featureOn("community")) {
    /* 只有这个功能自己的页面才有 offline-banner。
       首页也会加载本脚本，那里没有 banner，直接跳过，别把首页弄白。 */
    var offlineBanner = document.getElementById("offline-banner");
    if (offlineBanner) {
      document.body.classList.add("is-offline");
      offlineBanner.hidden = false;
      return;
    }
  }


  const feedEl = document.getElementById("comm-feed");
  if (!feedEl) return;

  const preview = Number(feedEl.dataset.preview) || 0;   // 0 = 完整模式
  const isPage = preview === 0;

  const el = {
    composer: document.getElementById("comm-composer"),
    loginTip: document.getElementById("comm-login-tip"),
    loginLink: document.getElementById("comm-login-link"),
    input: document.getElementById("comm-input"),
    send: document.getElementById("comm-send"),
    hint: document.getElementById("comm-hint"),
    more: document.getElementById("comm-more"),
    count: document.getElementById("comm-count"),
    imgBtn: document.getElementById("comm-img-btn"),
    imgInput: document.getElementById("comm-file"),
    imgPreview: document.getElementById("comm-img-preview"),
    sortBtns: Array.from(document.querySelectorAll(".comm-sort-btn")),
  };

  let me = null;
  let cursor = 0;
  let loading = false;
  let posting = false;
  let sort = "new";                       // new | hot
  const openComments = new Set();

  /* 发帖配图 */
  const MAX_IMAGES = 4;
  const pendingImages = [];               // 已上传成功的图片 { url, name }
  let uploading = 0;

  /* ---------- 工具 ---------- */

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function timeText(ts) {
    const diff = Date.now() - Number(ts || 0);
    if (diff < 0) return "刚刚";
    const m = Math.floor(diff / 60000);
    if (m < 1) return "刚刚";
    if (m < 60) return m + " 分钟前";
    const h = Math.floor(m / 60);
    if (h < 24) return h + " 小时前";
    const d = Math.floor(h / 24);
    if (d < 30) return d + " 天前";
    const dt = new Date(Number(ts));
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }

  async function api(path, opt) {
    const res = await fetch(path, Object.assign({ credentials: "same-origin", cache: "no-store" }, opt));
    let data = {};
    try { data = await res.json(); } catch { /* 忽略 */ }
    if (!res.ok || data.ok === false) throw new Error(data.error || "请求失败（" + res.status + "）");
    return data;
  }

  function setHint(text, kind) {
    if (!el.hint) return;
    el.hint.textContent = text || "";
    el.hint.className = "comm-hint" + (kind ? " is-" + kind : "");
  }

  /* ---------- 发帖配图 ---------- */

  function readFileDataURL(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ""));
      fr.onerror = () => reject(new Error("读取图片失败"));
      fr.readAsDataURL(file);
    });
  }

  function loadImageEl(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("这张图片打不开"));
      img.src = src;
    });
  }

  /* 最长边压到 1600 再转 JPEG；GIF 保留原图（会动） */
  async function compressImage(file) {
    const raw = await readFileDataURL(file);
    const isGif = file.type === "image/gif" || /\.gif$/i.test(file.name || "");
    if (isGif) return { data: raw, name: file.name || "image.gif" };

    const img = await loadImageEl(raw);
    const w0 = img.naturalWidth || img.width;
    const h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error("图片尺寸读不到");

    const max = 1600;
    const scale = Math.min(1, max / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("这个浏览器不支持压缩图片");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const data = canvas.toDataURL("image/jpeg", 0.85);
    return { data, name: (file.name || "image").replace(/\.[^.]+$/, "") + ".jpg" };
  }

  function renderImagePreview() {
    if (!el.imgPreview) return;
    el.imgPreview.hidden = !pendingImages.length;
    el.imgPreview.innerHTML = pendingImages.map((p, i) =>
      '<div class="comm-img-item">' +
        '<img src="' + esc(p.url) + '" alt="" loading="lazy" decoding="async" />' +
        '<button type="button" class="comm-img-remove" data-remove-img="' + i + '" aria-label="移除图片">×</button>' +
      '</div>'
    ).join("");
  }

  async function addImages(files) {
    if (!files.length) return;
    const room = MAX_IMAGES - pendingImages.length;
    if (room <= 0) return setHint("最多放 " + MAX_IMAGES + " 张图片", "err");

    const chosen = files.slice(0, room);
    let errMsg = files.length > room
      ? "最多放 " + MAX_IMAGES + " 张图片，只取了前 " + room + " 张"
      : "";

    uploading += chosen.length;
    if (el.send) el.send.disabled = true;
    for (let i = 0; i < chosen.length; i++) {
      setHint("图片上传中（" + (i + 1) + "/" + chosen.length + "）…");
      try {
        const file = chosen[i];
        if (!file.type || !file.type.startsWith("image/")) throw new Error("只能选图片文件");
        const prepared = await compressImage(file);
        const r = await api("/api/upload", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data: prepared.data, name: prepared.name }),
        });
        if (r.type !== "image") throw new Error("上传结果不是图片");
        pendingImages.push({ url: r.url, name: r.name || "" });
      } catch (err) {
        errMsg = (err && err.message) || "图片上传失败";
      }
    }
    uploading = Math.max(0, uploading - chosen.length);
    if (el.send) el.send.disabled = false;
    renderImagePreview();
    if (errMsg) setHint(errMsg, "err");
    else if (pendingImages.length) setHint("已添加 " + pendingImages.length + " 张图片", "ok");
    else setHint("");
  }

  if (el.imgBtn && el.imgInput) {
    el.imgBtn.addEventListener("click", () => {
      if (uploading) return;
      el.imgInput.click();
    });
    el.imgInput.addEventListener("change", () => {
      const files = Array.prototype.slice.call(el.imgInput.files || []);
      el.imgInput.value = "";
      if (files.length) addImages(files);
    });
  }

  if (el.imgPreview) {
    el.imgPreview.addEventListener("click", e => {
      const btn = e.target.closest("[data-remove-img]");
      if (!btn) return;
      const i = Number(btn.dataset.removeImg);
      if (i >= 0 && i < pendingImages.length) pendingImages.splice(i, 1);
      renderImagePreview();
      if (!pendingImages.length) setHint("");
    });
  }

  /* ---------- 渲染 ---------- */

  /* 头像：有就用图，没有就用用户名首字做占位。
     占位是纯 CSS 画的，不额外请求图片，空头像也不会显示破图。 */
  function avatarHtml(url, name) {
    if (url) {
      return '<img class="comm-avatar" src="' + esc(url) + '" alt="" loading="lazy" decoding="async" />';
    }
    const initial = String(name || "?").trim().slice(0, 1) || "?";
    return '<span class="comm-avatar is-ph" aria-hidden="true">' + esc(initial) + '</span>';
  }

  function postImagesHtml(images) {
    const list = (Array.isArray(images) ? images : [])
      .filter(u => typeof u === "string" && /^\/uploads\/files\/[0-9a-f]{20}\.(?:jpg|jpeg|png|gif|webp)$/i.test(u))
      .slice(0, MAX_IMAGES);
    if (!list.length) return "";
    return '<div class="comm-images" data-count="' + list.length + '">' +
      list.map(u =>
        '<a class="comm-img" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' +
          '<img src="' + esc(u) + '" alt="帖子图片" loading="lazy" decoding="async" />' +
        '</a>'
      ).join("") +
      '</div>';
  }

  function postHtml(p, opts) {
    const compact = !!(opts && opts.compact);
    const open = openComments.has(p.id);
    return '' +
      '<article class="comm-post' + (compact ? " is-compact" : "") + '" data-id="' + esc(p.id) + '">' +
        '<header class="comm-head">' +
          avatarHtml(p.avatar, p.name) +
          /* 默认只露用户名；点它才去查并展开 SID + QQ */
          '<button type="button" class="comm-name" data-act="who">' + esc(p.name || "匿名") + '</button>' +
          (p.verified ? '<span class="comm-v" title="已认证">V</span>' : '') +
          (p.status === "pending" ? '<span class="comm-pending">审核中</span>' : '') +
          '<span class="comm-who" hidden></span>' +
          '<time class="comm-time">' + esc(timeText(p.ts)) + '</time>' +
          (p.mine && !compact ? '<button type="button" class="comm-del" data-del="post">删除</button>' : '') +
        '</header>' +
        (p.body && String(p.body).trim() ? '<p class="comm-body">' + esc(p.body) + '</p>' : '') +
        postImagesHtml(p.images) +
        '<footer class="comm-foot">' +
          '<button type="button" class="comm-btn comm-like' + (p.liked ? " is-on" : "") + '" data-act="like">' +
            '<span class="comm-heart">' + (p.liked ? "♥" : "♡") + '</span>' +
            '<span class="comm-likes">' + (p.likeCount || 0) + '</span>' +
          '</button>' +
          '<button type="button" class="comm-btn" data-act="toggle-comments">' +
            '评论 <span class="comm-cc">' + (p.commentCount || 0) + '</span>' +
          '</button>' +
        '</footer>' +
        '<div class="comm-comments"' + (open ? '' : ' hidden') + '>' +
          '<div class="comm-cmt-list" data-list></div>' +
          '<form class="comm-cmt-form" data-cmt-form>' +
            '<input type="text" maxlength="300" placeholder="' + (me ? "写条评论…" : "登录后才能评论") + '"' +
              (me ? '' : ' disabled') + ' />' +
            '<button type="submit" class="btn btn-primary"' + (me ? '' : ' disabled') + '>发送</button>' +
          '</form>' +
        '</div>' +
      '</article>';
  }

  function emptyHtml() {
    return '<p class="comm-empty">还没有人发帖，来当第一个吧～</p>';
  }

  function previewMoreHtml() {
    return '<div class="comm-preview-more"><a href="community.html">看看全部发言 →</a></div>';
  }

  function renderPosts(posts, append) {
    const html = posts.map(p => postHtml(p)).join("");
    if (append) feedEl.insertAdjacentHTML("beforeend", html);
    else feedEl.innerHTML = html;
  }

  /* ---------- 信息流 ---------- */

  async function loadFeed(reset) {
    if (loading) return;
    loading = true;
    try {
      let url;
      if (preview) {
        /* 主页预览：拿最近 12 条，再按赞数挑前几条 */
        url = "/api/community-posts?limit=12";
      } else if (sort === "hot") {
        /* 最热：只在最近 30 条里排，不是全站历史，界面上有说明 */
        url = "/api/community-posts?limit=30";
      } else {
        url = "/api/community-posts" + (reset || !cursor ? "" : "?cursor=" + cursor);
      }

      const data = await api(url);
      if (data.loggedIn && !me) me = { loggedIn: true };

      if (preview) {
        const top = data.posts
          .slice()
          .sort((a, b) => (b.likeCount - a.likeCount) || (b.ts - a.ts))
          .slice(0, preview);
        feedEl.innerHTML = (top.length
          ? top.map(p => postHtml(p, { compact: true })).join("")
          : emptyHtml()) + previewMoreHtml();
        return;
      }

      cursor = data.nextCursor || 0;
      if (reset) feedEl.innerHTML = "";
      if (data.posts.length) {
        renderPosts(data.posts, !reset);
        data.posts.forEach(p => { if (openComments.has(p.id)) loadComments(p.id); });
      } else if (reset) {
        feedEl.innerHTML = emptyHtml();
      }

      if (el.count) {
        const n = feedEl.querySelectorAll(".comm-post").length;
        el.count.textContent = n ? "本次显示 " + n + " 条" : "";
      }

      if (el.more) {
        el.more.innerHTML = (sort === "new" && cursor)
          ? '<button type="button" class="comm-more-btn" id="comm-more-btn">加载更多</button>'
          : "";
        const moreBtn = document.getElementById("comm-more-btn");
        if (moreBtn) moreBtn.addEventListener("click", () => loadFeed(false));
      }
    } catch (err) {
      feedEl.innerHTML = '<p class="comm-empty">加载失败：' + esc(err.message) + '</p>';
    } finally {
      loading = false;
    }
  }

  /* ---------- 评论 ---------- */

  async function loadComments(postId) {
    const card = feedEl.querySelector('.comm-post[data-id="' + postId + '"]');
    if (!card) return;
    const box = card.querySelector("[data-list]");
    if (!box) return;
    box.innerHTML = '<span class="comm-cmt-loading">加载中…</span>';
    try {
      const data = await api("/api/community-comments?postId=" + encodeURIComponent(postId));
      if (!data.comments.length) {
        box.innerHTML = '<span class="comm-cmt-none">还没有评论。</span>';
        return;
      }
      box.innerHTML = data.comments.map(c => '' +
        '<div class="comm-cmt">' +
          '<span class="comm-cmt-head">' +
            avatarHtml(c.avatar, c.name) +
            '<button type="button" class="comm-cmt-name" data-act="who" data-cid="' + esc(c.id) + '">' +
              esc(c.name || "匿名") +
            '</button>' +
            (c.verified ? '<span class="comm-v" title="已认证">V</span>' : '') +
            (c.status === "pending" ? '<span class="comm-pending">审核中</span>' : '') +
            '<span class="comm-who" hidden></span>' +
            '<time>' + esc(timeText(c.ts)) + '</time>' +
            (c.mine ? '<button type="button" class="comm-del" data-del="comment" data-cid="' + esc(c.id) + '">删除</button>' : '') +
          '</span>' +
          '<span class="comm-cmt-body">' + esc(c.body) + '</span>' +
        '</div>'
      ).join("");
    } catch (err) {
      box.innerHTML = '<span class="comm-cmt-none">评论加载失败：' + esc(err.message) + '</span>';
    }
  }

  /* ---------- 交互 ---------- */

  feedEl.addEventListener("click", async e => {
    const card = e.target.closest(".comm-post");
    if (!card) return;
    const postId = card.dataset.id;

    const likeBtn = e.target.closest('[data-act="like"]');
    if (likeBtn) {
      if (!me) return requireLogin();
      likeBtn.disabled = true;
      try {
        const r = await api("/api/community-like", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ postId }),
        });
        likeBtn.classList.toggle("is-on", r.liked);
        likeBtn.querySelector(".comm-heart").textContent = r.liked ? "♥" : "♡";
        likeBtn.querySelector(".comm-likes").textContent = r.likeCount;
      } catch (err) {
        setHint(err.message, "err");
      } finally {
        likeBtn.disabled = false;
      }
      return;
    }

    const tg = e.target.closest('[data-act="toggle-comments"]');
    if (tg) {
      const box = card.querySelector(".comm-comments");
      const show = box.hidden;
      box.hidden = !show;
      if (show) { openComments.add(postId); await loadComments(postId); }
      else openComments.delete(postId);
      return;
    }

    /* 点用户名：展开 / 收起这个人的 SID 和 QQ 号（只对登录用户开放） */
    const who = e.target.closest('[data-act="who"]');
    if (who) {
      if (!me) return requireLogin();
      const head = who.parentElement;
      const info = head.querySelector(".comm-who");
      if (!info) return;
      if (!info.hidden) { info.hidden = true; return; }
      if (info.dataset.loaded) { info.hidden = false; return; }

      who.disabled = true;
      info.textContent = "查询中…";
      info.hidden = false;
      try {
        const cid = who.dataset.cid;
        const url = "/api/community-user?postId=" + encodeURIComponent(postId) +
          (cid ? "&commentId=" + encodeURIComponent(cid) : "");
        const d = await api(url);
        info.textContent = "SID " + (d.sid || "—") + " · QQ " + (d.qq || "—");
        info.dataset.loaded = "1";
      } catch (err) {
        info.textContent = err.message || "查不到";
      } finally {
        who.disabled = false;
      }
      return;
    }

    const del = e.target.closest("[data-del]");
    if (del) {
      const kind = del.dataset.del;
      if (!confirm("确定删除？删了就找不回来了。")) return;
      try {
        if (kind === "post") {
          await api("/api/community-posts?id=" + encodeURIComponent(postId), { method: "DELETE" });
          card.remove();
          openComments.delete(postId);
          if (!feedEl.querySelector(".comm-post")) feedEl.innerHTML = emptyHtml();
        } else {
          const cid = del.dataset.cid;
          await api("/api/community-comments?postId=" + encodeURIComponent(postId) + "&id=" + encodeURIComponent(cid), { method: "DELETE" });
          const row = del.closest(".comm-cmt");
          if (row) row.remove();
          const cc = card.querySelector(".comm-cc");
          if (cc) cc.textContent = Math.max(0, Number(cc.textContent) - 1);
        }
      } catch (err) {
        setHint(err.message, "err");
      }
    }
  });

  feedEl.addEventListener("submit", async e => {
    const form = e.target.closest("[data-cmt-form]");
    if (!form) return;
    e.preventDefault();
    const card = form.closest(".comm-post");
    const input = form.querySelector("input");
    const text = input.value.trim();
    if (!text) return;
    const btn = form.querySelector("button");
    btn.disabled = true;
    try {
      const r = await api("/api/community-comments", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: card.dataset.id, body: text }),
      });
      input.value = "";
      const c = r.comment;
      const box = card.querySelector("[data-list]");
      const none = box.querySelector(".comm-cmt-none");
      if (none) none.remove();
      box.insertAdjacentHTML("beforeend", '' +
        '<div class="comm-cmt">' +
          '<span class="comm-cmt-head">' +
            avatarHtml(c.avatar, c.name) +
            '<button type="button" class="comm-cmt-name" data-act="who" data-cid="' + esc(c.id) + '">' +
              esc(c.name || "匿名") +
            '</button>' +
            (c.verified ? '<span class="comm-v" title="已认证">V</span>' : '') +
            (c.status === "pending" ? '<span class="comm-pending">审核中</span>' : '') +
            '<span class="comm-who" hidden></span>' +
            '<time>刚刚</time>' +
            '<button type="button" class="comm-del" data-del="comment" data-cid="' + esc(c.id) + '">删除</button>' +
          '</span>' +
          '<span class="comm-cmt-body">' + esc(c.body) + '</span>' +
        '</div>');
      const cc = card.querySelector(".comm-cc");
      if (cc) cc.textContent = Number(cc.textContent) + 1;

      /* 评论也是后台审的，几秒后把这条列表重拉一次 */
      if (c.status === "pending") {
        setTimeout(() => {
          if (!openComments.has(card.dataset.id)) return;
          loadComments(card.dataset.id).catch(() => {});
        }, 4000);
      }
    } catch (err) {
      setHint(err.message, "err");
    } finally {
      btn.disabled = false;
    }
  });

  /* 发帖（只有独立页面才有这个框） */
  if (el.send) {
    el.send.addEventListener("click", async () => {
      if (posting) return;
      if (!me) return requireLogin();
      if (uploading) return setHint("图片还在上传，稍等…", "err");
      const text = el.input.value.trim();
      const images = pendingImages.map(p => p.url);
      if (!text && !images.length) return setHint("写点什么或者放几张图片吧", "err");
      if (text && text.length < 2) return setHint("多写几个字吧", "err");

      posting = true;
      el.send.disabled = true;
      el.send.textContent = "发布中…";
      setHint("");
      try {
        await api("/api/community-posts", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: text, images }),
        });
        el.input.value = "";
        pendingImages.length = 0;
        renderImagePreview();
        sort = "new";
        el.sortBtns.forEach(b => b.classList.toggle("is-active", b.dataset.sort === "new"));
        loadFeed(true);
        setHint("发布成功", "ok");
        /* 审查是后台跑的，一两秒后回来看一眼，让「审核中」能变成正式发布 */
        setTimeout(() => { if (!posting) loadFeed(true); }, 4000);
      } catch (err) {
        setHint(err.message, "err");
      } finally {
        posting = false;
        el.send.disabled = false;
        el.send.textContent = "发布";
      }
    });
  }

  /* 排序切换 */
  el.sortBtns.forEach(b => {
    b.addEventListener("click", () => {
      if (b.dataset.sort === sort) return;
      sort = b.dataset.sort;
      el.sortBtns.forEach(x => x.classList.toggle("is-active", x === b));
      cursor = 0;
      loadFeed(true);
    });
  });

  /* ---------- 登录状态 ---------- */

  /* 登录入口统一在设置页；带上 next 参数，登录完自动回到社区 */
  function requireLogin() {
    const page = location.pathname.split("/").pop() || "community.html";
    location.href = "profile.html?next=" + encodeURIComponent(page);
  }

  function applyAuth(loggedIn) {
    me = loggedIn ? (me || { loggedIn: true }) : null;
    if (el.composer) el.composer.hidden = !loggedIn;
    if (el.loginTip) el.loginTip.hidden = !!loggedIn;
  }

  if (el.loginLink) {
    el.loginLink.addEventListener("click", e => {
      e.preventDefault();
      const badge = document.getElementById("sid-badge");
      if (badge) badge.click();
    });
  }

  /* ---------- 启动 ---------- */

  /* 登录状态由 auth.js 统一广播，这里只订阅。
     以前是自己查一次 auth-me 就再也不更新，所以在弹窗里登录成功后，
     发帖框不出现、点赞还提示未登录。 */
  applyAuth(!!(window.__auth && window.__auth.loggedIn));
  document.addEventListener("auth:change", e => {
    const wasIn = !!me;
    applyAuth(!!(e.detail && e.detail.loggedIn));
    /* 从「未登录」变成「已登录」时重拉一次，让输入框和按钮状态跟上 */
    if (!wasIn && e.detail && e.detail.loggedIn) loadFeed(true);
  });

  loadFeed(true);
})();
