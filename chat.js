/* 在线对话：由站点服务器直连模型 API，不走聊天桥
 * ============================================================
 * 链路：这里 POST /api/chat-send { text }
 *       → 服务端做配额 + 输入审查 + 拼上下文 → 调模型
 *       → 直接返回 { ok, text, remaining }
 * ============================================================
 */
(() => {
  "use strict";

  /* 功能关闭时只显示「暂未开放」，不加载任何数据、不绑定任何事件。
     页面开关与后台对话权限彼此独立。 */
  if (window.featureOn && !window.featureOn("chat")) {
    /* 只有这个功能自己的页面才有 offline-banner。
       首页也会加载本脚本，那里没有 banner，直接跳过，别把首页弄白。 */
    var offlineBanner = document.getElementById("offline-banner");
    if (offlineBanner) {
      document.body.classList.add("is-offline");
      offlineBanner.hidden = false;
      return;
    }
  }


  const logEl = document.getElementById("chat-log");
  if (!logEl) return;

  const el = {
    form: document.getElementById("chat-form"),
    input: document.getElementById("chat-input"),
    send: document.getElementById("chat-send"),
    loginTip: document.getElementById("chat-login-tip"),
    loginLink: document.getElementById("chat-login-link"),
    quota: document.getElementById("chat-quota"),
    status: document.getElementById("chat-status"),
    exportBtn: document.getElementById("chat-export"),
    clearBtn: document.getElementById("chat-clear"),
    attachBtn: document.getElementById("chat-attach"),
    fileInput: document.getElementById("chat-file"),
    attachList: document.getElementById("chat-attach-list"),
    card: document.getElementById("chat-card"),
    menu: document.getElementById("chat-menu"),
  };

  let STORE_KEY = "";

  let me = null;
  let busy = false;
  let history = [];

  /* ---------- 工具 ---------- */

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  function api(path, opt) {
    return fetch(path, Object.assign({ credentials: "same-origin", cache: "no-store", redirect: "error" }, opt))
      .then(async res => {
        let data = {};
        try { data = await res.json(); } catch { /* 忽略 */ }
        if (!res.ok || data.ok === false) {
          const err = new Error(data.error || "请求失败（" + res.status + "）");
          err.data = data;
          err.status = res.status;
          throw err;
        }
        return data;
      });
  }

  function timeNow() {
    const d = new Date();
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  /* 每条消息一个稳定 id。右键删除靠它定位，不能靠数组下标 ——
     history 超过 200 条会 slice，下标会整体往前挪。 */
  let seq = 0;
  function newId() {
    seq += 1;
    return Date.now().toString(36) + "-" + seq.toString(36);
  }

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(history)); } catch { /* 无痕模式写不了，忽略 */ }
  }

  /* ---------- 渲染 ---------- */

  /* 附件：气泡里渲染成图片或下载链接。
     图片直接 img，其他给个带文件名的下载链接。 */
  function filesHtml(files) {
    if (!files || !files.length) return "";
    const inner = files.map(f => {
      const url = esc(f.url || "");
      if (f.type === "image") {
        return '<img class="chat-file-img" src="' + url + '" alt="" loading="lazy" />';
      }
      return '<a class="chat-file-doc" href="' + url + '" target="_blank" rel="noopener" download>' +
        '<span>' + esc(f.name || "文件") + '</span></a>';
    }).join("");
    return '<div class="chat-files">' + inner + "</div>";
  }

  function bubble(role, text, opts) {
    const cls = role === "me" ? "is-me" : "is-bot";
    const tag = (opts && opts.tag) ? '<span class="chat-tag">' + esc(opts.tag) + "</span>" : "";
    const isPending = (opts && opts.pending) ? " is-pending" : "";
    const idAttr = (opts && opts.id) ? ' data-id="' + esc(opts.id) + '"' : "";

    /* 只有自己那侧带头像。流萤和萨姆都不显示——
       她们本来就没有"社交形象"，去掉之后气泡更宽，长回复更好读。 */
    let av = "";
    if (role === "me") {
      const meAvatar = (window.__auth && window.__auth.avatar) || "";
      av = meAvatar
        ? '<img class="chat-avatar" src="' + esc(meAvatar) + '" alt="" />'
        : '<span class="chat-avatar is-ph">' + esc(((window.__auth && window.__auth.username) || "我").slice(0, 1)) + "</span>";
    }

    return '<div class="chat-row ' + cls + isPending + '"' + idAttr + '>' +
        av +
        '<div class="chat-bubble">' + tag +
          (text ? '<span class="chat-text">' + esc(text) + '</span>' : "") +
          filesHtml(opts && opts.files) +
          '<time class="chat-time">' + esc((opts && opts.time) || timeNow()) + '</time>' +
        '</div>' +
      '</div>';
  }

  function push(role, text, opts) {
    const files = (opts && opts.files) || [];
    const rec = {
      id: newId(),
      role, text,
      files: files.length ? files : undefined,
      time: (opts && opts.time) || timeNow(),
      tag: (opts && opts.tag) || "",
    };
    history.push(rec);
    if (history.length > 200) history = history.slice(-200);
    save();
    logEl.insertAdjacentHTML("beforeend", bubble(role, text, {
      id: rec.id,
      time: rec.time,
      tag: rec.tag,
      files: rec.files,
      pending: !!(opts && opts.pending),
    }));
    logEl.scrollTop = logEl.scrollHeight;
  }

  function restore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return;
      history = arr;

      /* 老记录没有 id（这版之前存的），在这里补上并回写一次 */
      let patched = false;
      history.forEach(x => {
        if (!x || !x.id) { x.id = newId(); patched = true; }
        logEl.insertAdjacentHTML("beforeend", bubble(x.role, x.text, {
          id: x.id, time: x.time, tag: x.tag, files: x.files,
        }));
      });
      if (patched) save();
      logEl.scrollTop = logEl.scrollHeight;
    } catch { /* 忽略 */ }
  }

  function setStatus(text, kind) {
    el.status.textContent = text || "";
    el.status.className = "chat-status" + (kind ? " is-" + kind : "");
  }

  /* ---------- 附件 ---------- */

  const textOnly = true;
  if (textOnly) { el.attachBtn?.remove(); el.fileInput?.remove(); }
  const pending = [];   // 待发送的附件 { url, name, type }
  const MAX_ATTACH = 3;

  function renderPending() {
    if (!el.attachList) return;
    if (!pending.length) {
      el.attachList.hidden = true;
      el.attachList.innerHTML = "";
      return;
    }
    el.attachList.hidden = false;
    el.attachList.innerHTML = pending.map((p, i) => {
      const thumb = p.type === "image"
        ? '<img src="' + esc(p.url) + '" alt="" />'
        : '<span style="font-size:1rem">📄</span>';
      return '<span class="chat-attach-item">' + thumb +
        '<span class="nm">' + esc(p.name || "附件") + '</span>' +
        '<button type="button" class="rm" data-rm="' + i + '" title="移除">×</button>' +
        '</span>';
    }).join("");
  }

  async function readAsDataUrl(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => rej(new Error("读取文件失败"));
      fr.readAsDataURL(file);
    });
  }

  /* 单个文件：校验大小 → 转 data URL → 交给 /api/upload。
     返回 true 表示已经进了 pending。 */
  async function uploadOne(file) {
    const isImg = /^image\//.test(file.type || "");
    const max = (isImg ? 3 : 8) * 1024 * 1024;
    if (file.size > max) {
      setStatus((isImg ? "图片" : "文件") + "不能超过 " + (max / 1024 / 1024) + "MB", "err");
      return false;
    }
    const dataUrl = await readAsDataUrl(file);
    const r = await api("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: dataUrl, name: file.name }),
    });
    pending.push({ url: r.url, name: r.name, type: r.type });
    return true;
  }

  /* 批量加入。点选择器、拖进来、粘贴都走这里，
     这样「最多 3 个」「单文件上限」只有一份实现，不会三处各写一遍。 */
  async function addFiles(list) {
    const files = Array.prototype.slice.call(list || []);
    if (!files.length) return 0;
    if (!me) {
      setStatus("先登录才能加附件", "err");
      return 0;
    }

    const room = MAX_ATTACH - pending.length;
    if (room <= 0) {
      setStatus("最多带 " + MAX_ATTACH + " 个附件", "err");
      return 0;
    }

    const use = files.slice(0, room);
    const skipped = files.length - use.length;

    if (el.attachBtn) el.attachBtn.disabled = true;
    let ok = 0;
    let fail = "";
    for (let i = 0; i < use.length; i++) {
      setStatus(use.length > 1 ? "正在上传 " + (i + 1) + "/" + use.length + "…" : "正在上传…", "wait");
      try {
        if (await uploadOne(use[i])) ok += 1;
      } catch (err) {
        fail = (err && err.message) ? err.message : "上传失败";
      }
      renderPending();
    }
    if (el.attachBtn) el.attachBtn.disabled = false;

    if (fail) setStatus(fail, "err");
    else if (skipped) setStatus("最多带 " + MAX_ATTACH + " 个，多出的 " + skipped + " 个没收", "err");
    else if (ok) setStatus("在线");
    return ok;
  }

  if (!textOnly && el.attachBtn && el.fileInput) {
    el.attachBtn.addEventListener("click", () => el.fileInput.click());
    el.fileInput.addEventListener("change", e => {
      /* 必须先复制成真数组再清空 value。
         FileList 是活引用，value = "" 之后连先前存下的那个引用也会变空
         （实测 before=2 → refLenAfterClear=0），addFiles 收到 0 个文件，
         表现就是「点了附件按钮没反应」。 */
      const list = Array.prototype.slice.call(e.target.files || []);
      e.target.value = "";
      addFiles(list);
    });
  }

  if (el.attachList) {
    el.attachList.addEventListener("click", e => {
      const btn = e.target.closest("[data-rm]");
      if (!btn) return;
      const i = Number(btn.dataset.rm);
      if (Number.isInteger(i) && i >= 0 && i < pending.length) {
        pending.splice(i, 1);
        renderPending();
      }
    });
  }

  /* ---------- 把文件拖进来 ---------- */

  /* 拖拽期间浏览器的默认行为是「拿这个文件打开当前页」，
     dragover / drop 都必须 preventDefault，否则一松手整个人就离开对话页了。
     挂在 document 上兜底，挂在卡片上只负责高亮。 */
  function dragHasFiles(e) {
    const dt = e.dataTransfer;
    if (!dt || !dt.types) return false;
    for (let i = 0; i < dt.types.length; i++) {
      if (dt.types[i] === "Files") return true;
    }
    return false;
  }

  let dragDepth = 0;

  document.addEventListener("dragover", e => {
    if (dragHasFiles(e)) e.preventDefault();
  });
  document.addEventListener("drop", e => {
    if (dragHasFiles(e)) e.preventDefault();
  });

  if (!textOnly && el.card) {
    el.card.addEventListener("dragenter", e => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      dragDepth += 1;
      el.card.classList.add("is-dragover");
    });

    el.card.addEventListener("dragover", e => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    });

    /* dragleave 触发时 dataTransfer.types 往往已经空了，
       再拿它判断会漏掉，这里按进出次数算，归零才收起提示。 */
    el.card.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) el.card.classList.remove("is-dragover");
    });

    el.card.addEventListener("drop", e => {
      if (!dragHasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      el.card.classList.remove("is-dragover");
      addFiles(e.dataTransfer ? e.dataTransfer.files : null);
    });
  }

  /* ---------- 个人密钥：浏览器只保留接口返回的非敏感状态 ---------- */
  const byId = id => document.getElementById(id);
  const keyButton = byId("chat-key");
  const k = Object.fromEntries(["dialog","form","state","fields","provider","secret","address","base",
    "model","manual","accept","fetch","message","save","delete","disable","close","retention"]
    .map(id => [id, byId("key-" + id)]));
  let editing = null;
  function showUsage() {
    const state = me?.keys;
    const p = state?.config;
    keyButton.hidden = !me;
    keyButton.classList.toggle("is-on", !!p?.enabled);
    keyButton.title = p?.enabled ? "正在使用个人密钥 · " + p.model : "设置个人 API Key";
    el.quota.textContent = !p ? "" : p.enabled ? "个人 Key · 网站不限次" :
      state.siteRemaining ? "今天还能聊 " + state.siteRemaining + " 条" : "网站额度用完，可添加个人 Key";
  }
  async function refreshKeys() {
    const owner = me;
    if (!owner || editing || document.hidden) return;
    try {
      const data = await api("/api/chat-personal");
      if (owner !== me || editing || data.config.revision < (owner.keys?.config.revision || 0)) return;
      if (owner.uid !== data.uid) throw new Error("账号已切换，请刷新");
      owner.keys = data;
      showUsage();
    } catch (err) {
      if (owner === me && !owner.keys) setStatus("个人设置加载失败，点击 API Key 重试", "err");
    }
  }
  function keyMessage(msg = "", error = false) {
    k.message.textContent = msg;
    k.message.classList.toggle("is-error", error);
    if (msg) k.message.scrollIntoView({block:"nearest"});
  }
  function baseValue() {
    return k.base.value.trim().replace(/\/+$/, "").replace(/\/(?:chat\/completions|models)$/i, "");
  }
  function sameProvider() {
    const p = editing.state.config;
    return p.hasKey && p.provider === k.provider.value && (p.provider !== "custom" || p.baseUrl === baseValue());
  }
  function keyControls() {
    const {state, pending} = editing;
    const saved = sameProvider();
    k.secret.placeholder = saved ? "已加密保存，留空不更换" : "填写此服务商的密钥";
    k.fields.disabled = !!pending || !state.available;
    const ready = !k.fields.disabled && k.accept.checked && (saved || k.secret.value.trim()) &&
      (k.provider.value !== "custom" || baseValue());
    k.fetch.disabled = !ready;
    k.save.disabled = !ready || !(k.model.value || k.manual.value.trim());
    k.disable.disabled = k.delete.disabled = !!pending;
  }
  function fillModels(ids, selected = "") {
    k.model.replaceChildren(...[...new Set(ids)].map(id => new Option(id, id)), new Option("手动填写模型 ID…",""));
    if (selected) k.model.value = ids.includes(selected) ? selected : "";
    k.manual.hidden = !!k.model.value;
    k.manual.value = k.model.value ? "" : selected;
  }
  function resetConnection() {
    k.secret.value = "";
    k.accept.checked = false;
    k.address.hidden = k.provider.value !== "custom";
    const item = editing.state.providers.find(p => p.id === k.provider.value);
    const current = sameProvider() ? editing.state.config.model : "";
    fillModels(current ? [current, ...item.models] : item.models, current);
    keyMessage();
    keyControls();
  }
  function closeKeys() {
    editing?.request?.abort();
    editing = null;
    k.form.reset();
    k.secret.value = k.base.value = k.manual.value = "";
    k.model.replaceChildren();
    k.dialog.close();
  }
  keyButton.addEventListener("click", async () => {
    const owner = me;
    if (!owner || editing || busy) return;
    if (!owner.keys) await refreshKeys();
    if (owner !== me || !owner.keys || editing || busy) return;
    const state = owner.keys, p = state.config;
    editing = {owner, state};
    k.provider.replaceChildren(...state.providers.map(item => new Option(item.name,item.id)));
    k.provider.value = p.provider || state.providers[0].id;
    k.base.value = p.baseUrl || "";
    k.state.textContent = p.enabled ? "已启用 · 不限次" : p.hasKey ? "已停用" : "网站额度";
    k.state.classList.toggle("is-on", p.enabled);
    k.delete.hidden = k.retention.hidden = !p.hasKey;
    k.delete.textContent = "删除密钥";
    k.disable.hidden = !p.enabled;
    resetConnection();
    k.dialog.showModal();
    k.dialog.scrollTop = 0;
    if (!state.available) keyMessage("对话暂不可用，仍可停用或删除已保存的密钥。", true);
  });
  k.close.onclick = closeKeys;
  k.dialog.oncancel = e => { e.preventDefault(); closeKeys(); };
  window.addEventListener("pagehide", () => { if (editing) closeKeys(); });
  k.provider.onchange = () => {
    k.base.value = k.provider.value === "custom" ? editing.state.config.baseUrl || "" : "";
    resetConnection();
  };
  k.base.oninput = resetConnection;
  k.model.onchange = () => {
    k.manual.hidden = !!k.model.value;
    if (!k.manual.hidden) k.manual.focus();
    keyControls();
  };
  k.fields.oninput = () => {
    if (!editing) return;
    editing.confirmDelete = false;
    k.delete.textContent = "删除密钥";
    keyMessage();
    keyControls();
  };
  async function changeKeys(action) {
    const task = editing;
    if (!task || task.pending || me !== task.owner) return;
    const usingKey = action === "models" || action === "enable";
    if (usingKey && (!k.accept.checked || !k.form.reportValidity())) return;
    const data = {uid:me.uid, revision:task.state.config.revision, action};
    if (usingKey) {
      data.acceptRisk = true;
      data.provider = k.provider.value;
      if (data.provider === "custom") data.baseUrl = baseValue();
      if (k.secret.value) data.apiKey = k.secret.value.trim();
      if (action === "enable") data.model = k.model.value || k.manual.value.trim();
    }
    task.pending = true;
    task.request = new AbortController();
    keyControls();
    keyMessage(action === "models" ? "正在获取模型…" : "正在更新设置…");
    try {
      const result = await api("/api/chat-personal", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify(data), signal:task.request.signal,
      });
      if (editing !== task || me !== task.owner) return;
      if (action === "models") {
        const selected = k.model.value || k.manual.value.trim();
        fillModels(result.models, result.models.includes(selected) ? selected : "");
        keyMessage("已获取 " + result.models.length + " 个模型，请选择支持文本对话的模型。");
      } else {
        me.keys = result;
        closeKeys();
        showUsage();
        setStatus({enable:"已启用个人 Key",disable:"已切回网站额度",delete:"个人密钥已删除"}[action]);
      }
    } catch (err) {
      if (editing !== task) return;
      if (err.status === 409) {
        closeKeys();
        setStatus(err.message, "err");
        refreshKeys();
      } else keyMessage(err.message || "更新失败，请重试", true);
    } finally {
      if (editing === task) { task.pending = false; keyControls(); }
    }
  }
  k.form.onsubmit = e => { e.preventDefault(); if (!k.save.disabled) changeKeys("enable"); };
  k.fetch.onclick = () => changeKeys("models");
  k.disable.onclick = () => changeKeys("disable");
  k.delete.onclick = () => {
    if (editing.confirmDelete) return changeKeys("delete");
    editing.confirmDelete = true;
    k.delete.textContent = "确认删除";
    keyMessage("将从本站删除此密钥，所有设备恢复网站额度。再次点击确认。", true);
  };

  /* ---------- 发消息 ---------- */

  el.form.addEventListener("submit", async e => {
    e.preventDefault();
    if (busy) return;

    const text = el.input.value.trim();
    const files = pending.slice();          // 快照，发送期间用户可以继续选
    if (!text && !files.length) return;
    if (!me) return requireLogin();
    if (!me.keys) {
      setStatus("请先确认个人 Key 设置，再重新发送", "err");
      refreshKeys();
      return;
    }
    const sender = me;

    busy = true;
    el.send.disabled = keyButton.disabled = true;
    el.input.value = "";
    pending.length = 0;
    renderPending();
    push("me", text, files.length ? { files } : null);

    /* 先放一个「正在输入」的占位气泡 */
    const holder = document.createElement("div");
    holder.className = "chat-row is-bot is-pending";
    holder.innerHTML = '<div class="chat-bubble"><span class="chat-dots"><i></i><i></i><i></i></span></div>';
    logEl.appendChild(holder);
    logEl.scrollTop = logEl.scrollHeight;
    setStatus("bot 正在输入…", "wait");

    try {
      const r = await api("/api/chat-send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, uid:sender.uid, personalRevision:sender.keys.config.revision }),
      });
      if (me !== sender) return;
      if (typeof r.remaining === "number") {
        sender.keys.siteRemaining = r.remaining;
        showUsage();
      }

      holder.remove();
      push("bot", String(r.text || "（没有回复）"), r.blocked ? { tag: "提示" } : null);
      setStatus("在线");
    } catch (err) {
      holder.remove();
      if (me !== sender) return;
      const msg = err && err.message ? err.message : "发送失败";
      push("bot", "（出错了）" + msg, { tag: "错误" });
      setStatus(msg, "err");
      if (err.status === 409) refreshKeys();
      /* 额度用完仍保留设置入口，切换个人密钥无需重新加载。 */
      if (err && err.data && err.data.remaining === 0) {
        sender.keys.siteRemaining = 0;
        showUsage();
      }
    } finally {
      busy = false;
      el.send.disabled = keyButton.disabled = false;
      el.input.focus();
    }
  });

  /* ---------- 导出对话 ---------- */

  /* 只导出这台设备上 localStorage 里存的那份（最多 200 条）。
     服务端只存有限的最近上下文，不作为可导出的聊天存档。 */
  function exportHistory() {
    if (!history.length) {
      setStatus("还没聊过，没东西可导", "err");
      setTimeout(() => setStatus("在线"), 2600);
      return;
    }

    const who = r => (r === "me" ? "我" : "流萤");
    const body = history.map(m => {
      const tag = m.tag ? "（" + m.tag + "）" : "";
      return "**" + m.time + " · " + who(m.role) + tag + "**\n\n" + m.text;
    }).join("\n\n");

    const d = new Date();
    const p = n => String(n).padStart(2, "0");
    const stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      "-" + p(d.getHours()) + p(d.getMinutes());

    const md = "# 和流萤的对话\n\n" +
      "- 导出时间：" + d.toLocaleString("zh-CN") + "\n" +
      "- 共 " + history.length + " 条\n" +
      "- 来源：这台设备浏览器里存的记录\n\n---\n\n" + body + "\n";

    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "流萤对话-" + stamp + ".md";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    /* 不占用状态栏，直接在按钮上给个反馈 */
    const btn = el.exportBtn;
    if (btn) {
      const old = btn.textContent;
      btn.textContent = "已导出 " + history.length + " 条";
      btn.disabled = true;
      setTimeout(() => { btn.textContent = old; btn.disabled = false; }, 1800);
    }
  }

  if (el.exportBtn) el.exportBtn.addEventListener("click", exportHistory);

  /* ---------- 清空记录 ---------- */

  /* 点两次才真的删。这类操作没有撤销，一次误点整段就没了；
     3 秒内不点第二下自动复位。 */
  let clearArmedAt = 0;
  let clearTimer = 0;

  function resetClearBtn() {
    if (!el.clearBtn) return;
    el.clearBtn.textContent = "清空记录";
    el.clearBtn.classList.remove("is-armed");
    clearArmedAt = 0;
  }

  async function doClear() {
    history = [];
    logEl.innerHTML = "";
    pending.length = 0;
    renderPending();
    try { localStorage.removeItem(STORE_KEY); } catch { /* 无痕模式下写不了，忽略 */ }
    resetClearBtn();
    setStatus("记录已清空");

    /* 同步清除服务端最近的对话上下文。
       让服务器把上下文轮次推一格，下一句开始就是全新对话。 */
    try {
      await api("/api/chat-clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      setStatus("记录已清空，bot 也忘了前面的内容");
    } catch {
      setStatus("本地清好了，但没能让 bot 忘掉前文", "err");
    }
    setTimeout(() => { if (!busy) setStatus("在线"); }, 3200);
  }

  function onClearClick() {
    if (busy) return setStatus("请等这一条回复结束后再清空");
    const now = Date.now();
    if (!clearArmedAt || now - clearArmedAt > 3000) {
      clearArmedAt = now;
      el.clearBtn.textContent = "再点一次";
      el.clearBtn.classList.add("is-armed");
      clearTimeout(clearTimer);
      clearTimer = setTimeout(resetClearBtn, 3000);
      return;
    }
    clearTimeout(clearTimer);
    doClear();
  }

  if (el.clearBtn) el.clearBtn.addEventListener("click", onClearClick);

  /* ---------- 单条消息：右键 / 长按删除 ---------- */

  let menuId = null;
  let menuOpenedAt = 0;

  function closeMenu() {
    menuId = null;
    if (el.menu) el.menu.hidden = true;
  }

  function openMenu(x, y, id) {
    if (!el.menu) return;
    menuId = id;
    menuOpenedAt = Date.now();
    el.menu.hidden = false;

    /* 先显示再量尺寸。贴着右边/下边弹的时候往里挪，别被视口切掉。 */
    const mw = el.menu.offsetWidth;
    const mh = el.menu.offsetHeight;
    const left = Math.max(8, Math.min(x, window.innerWidth - mw - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - mh - 8));
    el.menu.style.left = left + "px";
    el.menu.style.top = top + "px";

    const first = el.menu.querySelector("button");
    if (first) first.focus();
  }

  function deleteMessage(id) {
    const i = history.findIndex(x => x && x.id === id);
    if (i < 0) return false;
    history.splice(i, 1);
    save();
    const row = logEl.querySelector('.chat-row[data-id="' + id + '"]');
    if (row) row.remove();
    return true;
  }

  /* 桌面：右键 */
  logEl.addEventListener("contextmenu", e => {
    const row = e.target.closest(".chat-row[data-id]");
    if (!row) return;
    e.preventDefault();
    openMenu(e.clientX, e.clientY, row.getAttribute("data-id"));
  });

  /* 手机：长按 500ms。手指挪动超过 8px 就算滚动，取消。 */
  let pressTimer = 0;
  let pressFrom = null;
  let pressMoved = false;

  logEl.addEventListener("touchstart", e => {
    const row = e.target.closest(".chat-row[data-id]");
    if (!row || e.touches.length !== 1) return;
    const t = e.touches[0];
    pressFrom = { x: t.clientX, y: t.clientY };
    pressMoved = false;
    clearTimeout(pressTimer);
    pressTimer = setTimeout(() => {
      if (pressMoved) return;
      if (navigator.vibrate) navigator.vibrate(12);
      openMenu(t.clientX, t.clientY, row.getAttribute("data-id"));
    }, 500);
  }, { passive: true });

  logEl.addEventListener("touchmove", e => {
    if (!pressFrom) return;
    const t = e.touches[0];
    if (!t) return;
    if (Math.abs(t.clientX - pressFrom.x) > 8 || Math.abs(t.clientY - pressFrom.y) > 8) {
      pressMoved = true;
      clearTimeout(pressTimer);
    }
  }, { passive: true });

  ["touchend", "touchcancel"].forEach(ev => {
    logEl.addEventListener(ev, () => {
      clearTimeout(pressTimer);
      pressFrom = null;
    }, { passive: true });
  });

  if (el.menu) {
    el.menu.addEventListener("click", e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.getAttribute("data-act");
      const id = menuId;
      closeMenu();
      if (act === "del" && id && deleteMessage(id)) {
        setStatus("这条删掉了");
        setTimeout(() => { if (!busy) setStatus("在线"); }, 2000);
      }
    });
  }

  /* 点外面关掉。长按松手会带出一个 click，紧接着把刚开的菜单关掉，
     所以 300ms 内的 click 一律不理。 */
  document.addEventListener("click", e => {
    if (!el.menu || el.menu.hidden) return;
    if (Date.now() - menuOpenedAt < 300) return;
    if (!el.menu.contains(e.target)) closeMenu();
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeMenu();
  });

  window.addEventListener("resize", closeMenu);
  /* 消息列表自己滚不会冒泡到 window，用 capture 才收得到 */
  window.addEventListener("scroll", closeMenu, true);

  /* ---------- 登录状态 ---------- */

  /* 登录入口统一在设置页；带上 next 参数，登录完自动回到对话页 */
  function requireLogin() {
    const page = location.pathname.split("/").pop() || "chat.html";
    location.href = "profile.html?next=" + encodeURIComponent(page);
  }

  function applyAuth(auth) {
    const loggedIn = !!(auth?.loggedIn && auth.uid);
    const uid = loggedIn ? auth.uid : "";
    if (uid !== (me?.uid || "")) {
      if (editing) closeKeys();
      me = loggedIn ? {uid} : null;
      history = [];
      el.input.value = el.quota.textContent = logEl.textContent = "";
      STORE_KEY = "chat-history-v2:" + uid;
      resetClearBtn();
      showUsage();
      if (me) { restore(); loadBroadcasts(); refreshKeys(); }
    }
    el.form.hidden = !loggedIn;
    el.loginTip.hidden = !!loggedIn;
    if (loggedIn) {
      setStatus("在线");
      if (!editing) el.input.focus();
    } else {
      setStatus("需要登录");
    }
  }

  if (el.loginLink) {
    el.loginLink.addEventListener("click", e => {
      e.preventDefault();
      requireLogin();
    });
  }

  /* ---------- 流萤的主动消息 ---------- */

  const cursors = new Map();
  async function loadBroadcasts() {
    const owner = me;
    if (!owner || owner.loading || document.hidden) return;
    owner.loading = true;
    const key = "chat-broadcast-seen:" + owner.uid;
    let seen = cursors.get(key) || 0;
    try { seen = Math.max(seen, Number(localStorage.getItem(key)) || 0); } catch {}
    try {
      const d = await api("/api/chat-broadcast?since=" + seen);
      if (owner !== me || document.hidden) return;
      for (const item of d.items) {
        if (!(item.ts > seen)) continue;
        push("bot", item.text, { tag: item.kind === "greeting" ? "流萤 · 留言" : "站内消息", time: new Date(item.ts).toLocaleString("zh-CN") });
        seen = item.ts;
      }
      cursors.set(key, seen);
      try { localStorage.setItem(key, String(seen)); } catch {}
      if (d.unreadId) {
        await api("/api/chat-broadcast", {method:"PUT", headers:{"Content-Type":"application/json"},
          body:JSON.stringify({id:d.unreadId})});
        if (owner === me && !document.hidden) window.SamLampUI?.postMessage("chat-read");
      }
    } catch { /* 下次轮询再试，读取消息不会触发生成。 */ }
    finally { owner.loading = false; }
  }
  applyAuth(window.__auth);
  document.addEventListener("auth:change", e => applyAuth(e.detail));
  document.addEventListener("visibilitychange", loadBroadcasts);
  document.addEventListener("visibilitychange", refreshKeys);
  setInterval(loadBroadcasts, 60000);
})();
