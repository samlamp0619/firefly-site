/* 管理令牌只在本页内存中保留；接口在服务端独立鉴权。 */
(() => {
  "use strict";

  let credential = "";

  const $ = id => document.getElementById(id);

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  async function api(path, opt = {}) {
    const res = await fetch(path, { ...opt, mode: "same-origin", credentials: "omit",
      cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" });
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.ok !== true) {
      throw new Error(data?.error || ("请求失败（" + res.status + "）"));
    }
    return data;
  }

  function adminApi(path, opt = {}) {
    const headers = new Headers(opt.headers);
    headers.set("Authorization", "Bearer " + credential);
    return api(path, { ...opt, headers });
  }

  function fmtTime(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    const p = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate())
      + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  /* 把 UTC 的 ISO 转成本地可读；服务端给的 createdAt 已经是 ISO */
  function fmtLocal(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    const p = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate())
      + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  /* ============================================================
     登录
     ============================================================ */

  function showLogin(msg) {
    $("admin-login").hidden = false;
    $("admin-body").hidden = true;
    $("admin-logout").hidden = true;
    if (msg) {
      $("admin-login-msg").textContent = msg;
      $("admin-login-msg").className = "auth-msg is-err";
    }
  }

  function showBody() {
    $("admin-login").hidden = true;
    $("admin-body").hidden = false;
    $("admin-logout").hidden = false;
  }

  $("admin-login-form").addEventListener("submit", async e => {
    e.preventDefault();
    const input = $("admin-token");
    const submit = $("admin-login-submit");
    const msg = $("admin-login-msg");
    const t = (input.value || "").trim();
    if (!t) {
      msg.textContent = "请输入管理员令牌";
      msg.className = "auth-msg is-err";
      return;
    }

    submit.disabled = true;
    msg.textContent = "验证中…";
    msg.className = "auth-msg";

    credential = t;
    input.value = "";
    try {
      await adminApi("/api/admin-stats");
      msg.textContent = "";
      showBody();
      loadAll();
    } catch (err) {
      credential = "";
      msg.textContent = err.message || "令牌不对";
      msg.className = "auth-msg is-err";
    } finally {
      submit.disabled = false;
    }
  });

  $("admin-logout").addEventListener("click", () => {
    credential = "";
    showLogin();
    location.reload();
  });

  /* ============================================================
     概览
     ============================================================ */

  async function loadStats() {
    const d = await adminApi("/api/admin-stats");
    $("st-accounts").textContent = d.accounts;
    $("st-verified").textContent = d.verified;
    $("st-posts").textContent = d.posts;
    $("st-comments").textContent = d.comments;
    $("st-likes").textContent = d.likes;
    $("st-today-chat").textContent = d.todayChat;
    $("admin-updated").textContent = "更新于 " + fmtLocal(d.serverNow);

    /* 最近 7 天柱状图，纯 CSS 高度 */
    const max = Math.max(1, ...d.week.map(x => x.count));
    $("admin-week").innerHTML = d.week.map(x =>
      '<div class="admin-bar" title="' + esc(x.day) + "：" + x.count + ' 条">' +
        '<i style="height:' + Math.round((x.count / max) * 100) + '%"></i>' +
        '<em>' + esc(x.day) + "</em>" +
      "</div>"
    ).join("");
  }

  /* ============================================================
     账号
     ============================================================ */

  let accounts = [];

  async function loadAccounts() {
    $("acct-count").textContent = "读取中…";
    const d = await adminApi("/api/auth-admin");
    accounts = d.users || [];
    $("acct-count").textContent = "共 " + d.count + " 个" + (d.truncated ? "（只显示前 " + d.shown + " 个）" : "");
    renderAccounts();
  }

  function renderAccounts() {
    const q = ($("acct-search").value || "").trim().toLowerCase();
    const list = q
      ? accounts.filter(u =>
          (u.username || "").toLowerCase().indexOf(q) >= 0 ||
          (u.sid || "").indexOf(q) >= 0 ||
          (u.qq || "").indexOf(q) >= 0)
      : accounts;

    $("acct-empty").hidden = list.length > 0;

    $("acct-tbody").innerHTML = list.map(u => {
      const v = u.verified
        ? '<span class="admin-v">黄V</span>'
        : '<span class="admin-nov">—</span>';
      return '<tr data-regid="' + esc(u.regId) + '">' +
        '<td class="admin-sid">' + esc(u.sid) + "</td>" +
        '<td>' + esc(u.username) + "</td>" +
        '<td class="admin-qq">' + esc(u.qq || "—") + "</td>" +
        "<td>" + v + "</td>" +
        '<td class="admin-when">' + esc(fmtLocal(u.createdAt)) + "</td>" +
        '<td class="admin-ops">' +
          '<button type="button" class="admin-op" data-act="verify">' + (u.verified ? "取消黄V" : "给黄V") + "</button>" +
          '<button type="button" class="admin-op" data-act="reset">重置密码</button>' +
          '<button type="button" class="admin-op is-danger" data-act="delete">删除</button>' +
        "</td>" +
      "</tr>";
    }).join("");
  }

  $("acct-search").addEventListener("input", renderAccounts);
  $("acct-reload").addEventListener("click", () => loadAccounts().catch(err => alert(err.message)));

  /* 表格上的操作（事件委托） */
  $("acct-tbody").addEventListener("click", async e => {
    const btn = e.target.closest(".admin-op");
    if (!btn) return;
    const tr = e.target.closest("tr");
    const regId = tr && tr.dataset.regid;
    const user = accounts.find(u => u.regId === regId);
    if (!user) return;

    const act = btn.dataset.act;
    btn.disabled = true;

    try {
      if (act === "verify") {
        const next = !user.verified;
        if (!confirm((next ? "授予" : "取消") + user.username + " 的认证？")) return;
        await adminApi("/api/auth-admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "set-verified", regId, verified: next }),
        });
        user.verified = next;
        renderAccounts();
        loadStats().catch(() => {});
      }

      if (act === "reset") {
        const pw = prompt("给 " + user.username + "（SID " + user.sid + "）设一个新密码：\n至少 8 位。", "");
        if (pw === null) { btn.disabled = false; return; }
        if (pw.length < 8) { alert("密码至少 8 位"); btn.disabled = false; return; }
        const r = await adminApi("/api/auth-admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reset-password", regId, password: pw }),
        });
        alert("已重置：" + r.username + "（SID " + r.sid + "）");
      }

      if (act === "delete") {
        const ok = confirm(
          "确定删除账号？\n\n" + user.username + "（SID " + user.sid + "，QQ " + (user.qq || "—") + "）\n\n" +
          "号码会作废保留，不会被下一个人占用。"
        );
        if (!ok) { btn.disabled = false; return; }
        await adminApi("/api/auth-admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete", regId, freeSid: false }),
        });
        accounts = accounts.filter(u => u.regId !== regId);
        renderAccounts();
        loadStats().catch(() => {});
      }
    } catch (err) {
      alert(err.message || "操作失败");
    } finally {
      btn.disabled = false;
    }
  });

  /* ============================================================
     社区
     ============================================================ */

  let postCursor = 0;
  let postItems = [];

  async function loadPosts(more) {
    if (!more) { postCursor = 0; postItems = []; $("post-list").innerHTML = ""; }
    $("post-count").textContent = "读取中…";

    const qs = "?limit=30" + (postCursor ? "&cursor=" + postCursor : "");
    const d = await api("/api/community-posts" + qs);
    const list = d.posts || [];
    postItems = postItems.concat(list);
    postCursor = d.nextCursor || 0;

    $("post-count").textContent = "共 " + (d.count == null ? postItems.length : d.count) + " 条";
    $("post-more").hidden = !postCursor;
    $("post-empty").hidden = postItems.length > 0;

    $("post-list").innerHTML = postItems.map(p =>
      '<article class="admin-post" data-id="' + esc(p.id) + '">' +
        '<div class="admin-post-head">' +
          "<b>" + esc(p.name) + "</b>" +
          '<span class="admin-post-meta">SID ' + esc(p.sid) + " · " + esc(fmtLocal(new Date(p.ts).toISOString())) + "</span>" +
          (p.verified ? '<span class="admin-v">黄V</span>' : "") +
        "</div>" +
        '<p class="admin-post-body">' + esc(p.body) + "</p>" +
        '<div class="admin-post-foot">' +
          "<span>♥ " + p.likeCount + " · 评论 " + p.commentCount + "</span>" +
          '<button type="button" class="admin-op" data-act="comments">看评论</button>' +
          '<button type="button" class="admin-op is-danger" data-act="del-post">删帖</button>' +
        "</div>" +
        '<div class="admin-comments" hidden></div>' +
      "</article>"
    ).join("");
  }

  $("post-reload").addEventListener("click", () => loadPosts(false).catch(err => alert(err.message)));
  $("post-more").addEventListener("click", () => loadPosts(true).catch(err => alert(err.message)));

  $("post-list").addEventListener("click", async e => {
    const btn = e.target.closest(".admin-op");
    if (!btn) return;
    const card = e.target.closest(".admin-post");
    const id = card && card.dataset.id;
    if (!id) return;

    const act = btn.dataset.act;
    btn.disabled = true;

    try {
      if (act === "comments") {
        const box = card.querySelector(".admin-comments");
        if (!box.hidden) { box.hidden = true; btn.disabled = false; return; }
        box.hidden = false;
        box.innerHTML = '<p class="admin-tip">读取中…</p>';

        const d = await api("/api/community-comments?postId=" + encodeURIComponent(id) + "&limit=100");
        const list = d.comments || [];
        if (!list.length) {
          box.innerHTML = '<p class="admin-tip">这条还没有评论</p>';
        } else {
          box.innerHTML = list.map(c =>
            '<div class="admin-comment" data-cid="' + esc(c.id) + '">' +
              '<div class="admin-comment-head"><b>' + esc(c.name) + "</b>" +
                '<span class="admin-post-meta">' + esc(fmtLocal(new Date(c.ts).toISOString())) + "</span></div>" +
              '<p class="admin-comment-body">' + esc(c.body) + "</p>" +
              '<button type="button" class="admin-op is-danger" data-act="del-comment">删除评论</button>' +
            "</div>"
          ).join("");
        }
      }

      if (act === "del-post") {
        if (!confirm("确定删除这条帖子？评论和点赞也会一起留在库里但不再显示。")) { btn.disabled = false; return; }
        await adminApi("/api/community-posts?id=" + encodeURIComponent(id), { method: "DELETE" });
        card.remove();
        postItems = postItems.filter(p => p.id !== id);
        loadStats().catch(() => {});
      }

      if (act === "del-comment") {
        const cid = e.target.closest(".admin-comment").dataset.cid;
        if (!confirm("确定删除这条评论？")) { btn.disabled = false; return; }
        await adminApi("/api/community-comments?postId=" + encodeURIComponent(id) + "&id=" + encodeURIComponent(cid), { method: "DELETE" });
        const node = e.target.closest(".admin-comment");
        if (node) node.remove();
        loadStats().catch(() => {});
      }
    } catch (err) {
      alert(err.message || "操作失败");
    } finally {
      btn.disabled = false;
    }
  });

  /* ============================================================
     投稿 / 点歌
     ============================================================ */

  let subs = [];

  async function loadSubs() {
    $("sub-count").textContent = "读取中…";
    const d = await adminApi("/api/submissions");
    subs = d.items || [];
    /* 新的在前，方便一眼看到最近的 */
    subs.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    $("sub-count").textContent = "共 " + d.count + " 条";
    renderSubs();
  }

  function renderSubs() {
    const q = ($("sub-search").value || "").trim().toLowerCase();
    const list = q
      ? subs.filter(s =>
          (s.song || "").toLowerCase().indexOf(q) >= 0 ||
          (s.singer || "").toLowerCase().indexOf(q) >= 0 ||
          (s.submitter || "").toLowerCase().indexOf(q) >= 0)
      : subs;

    $("sub-empty").hidden = list.length > 0;

    $("sub-tbody").innerHTML = list.map(s =>
      '<tr data-id="' + esc(s.id) + '">' +
        '<td class="admin-when">' + esc(fmtLocal(s.at)) + "</td>" +
        "<td>" + esc(s.song || "—") + "</td>" +
        '<td class="admin-when">' + esc(s.singer || "—") + "</td>" +
        "<td>" + esc(s.submitter || "—") + "</td>" +
        '<td class="admin-ops"><button type="button" class="admin-op is-danger" data-act="del-sub">删除</button></td>' +
      "</tr>"
    ).join("");
  }

  $("sub-search").addEventListener("input", renderSubs);
  $("sub-reload").addEventListener("click", () => loadSubs().catch(err => alert(err.message)));

  $("sub-tbody").addEventListener("click", async e => {
    const btn = e.target.closest(".admin-op");
    if (!btn) return;
    const tr = e.target.closest("tr");
    const id = tr && tr.dataset.id;
    const rec = subs.find(s => s.id === id);
    if (!rec) return;

    if (!confirm("删掉这条投稿？\n\n" + (rec.song || "") + " / " + (rec.submitter || "匿名"))) return;

    btn.disabled = true;
    try {
      await adminApi("/api/submissions?id=" + encodeURIComponent(id), { method: "DELETE" });
      subs = subs.filter(s => s.id !== id);
      $("sub-count").textContent = "共 " + subs.length + " 条";
      renderSubs();
    } catch (err) {
      alert(err.message || "删除失败");
    } finally {
      btn.disabled = false;
    }
  });

  $("sub-export").addEventListener("click", () => {
    if (!subs.length) return alert("还没有投稿可导出");
    downloadCsv("投稿汇总-" + bjToday() + ".csv",
      ["时间", "歌曲", "原唱", "投稿人"],
      subs.map(s => [fmtLocal(s.at), s.song || "", s.singer || "", s.submitter || ""]));
  });

  /* ============================================================
     考核记录
     ============================================================ */

  let exams = [];

  async function loadExams() {
    $("exam-count").textContent = "读取中…";
    const d = await adminApi("/api/exam-results");
    exams = d.items || [];
    $("exam-count").textContent = "共 " + d.count + " 条";
    renderExams();
  }

  function fmtDur(sec) {
    const n = Number(sec);
    if (!Number.isFinite(n) || n <= 0) return "—";
    const m = Math.floor(n / 60);
    return m ? m + " 分 " + (n % 60) + " 秒" : n + " 秒";
  }

  function renderExams() {
    const q = ($("exam-search").value || "").trim().toLowerCase();
    const list = q
      ? exams.filter(x =>
          (x.nickname || "").toLowerCase().indexOf(q) >= 0 ||
          (x.qq || "").indexOf(q) >= 0)
      : exams;

    $("exam-empty").hidden = list.length > 0;

    $("exam-tbody").innerHTML = list.map(x => {
      const score = (x.score == null ? "—" : x.score) + (x.total ? " / " + x.total : "");
      const badge = x.preview ? ' <span class="admin-nov">预览</span>' : "";
      return '<tr data-id="' + esc(x.id) + '">' +
        "<td>" + esc(x.nickname || "—") + badge + "</td>" +
        '<td class="admin-qq">' + esc(x.qq || "—") + "</td>" +
        '<td class="admin-sid">' + esc(String(score)) + "</td>" +
        '<td class="admin-when">' + esc(fmtDur(x.durationSec)) + "</td>" +
        '<td class="admin-when">' + esc(fmtLocal(x.submittedAt)) + "</td>" +
        '<td class="admin-ops"><button type="button" class="admin-op is-danger" data-act="del-exam">删除</button></td>' +
      "</tr>";
    }).join("");
  }

  $("exam-search").addEventListener("input", renderExams);
  $("exam-reload").addEventListener("click", () => loadExams().catch(err => alert(err.message)));

  $("exam-tbody").addEventListener("click", async e => {
    const btn = e.target.closest(".admin-op");
    if (!btn) return;
    const tr = e.target.closest("tr");
    const id = tr && tr.dataset.id;
    const rec = exams.find(x => x.id === id);
    if (!rec) return;

    if (!confirm("删掉这份答卷？\n\n" + (rec.nickname || rec.qq) + "  " + rec.score + " 分")) return;

    btn.disabled = true;
    try {
      await adminApi("/api/exam-results?id=" + encodeURIComponent(id), { method: "DELETE" });
      exams = exams.filter(x => x.id !== id);
      $("exam-count").textContent = "共 " + exams.length + " 条";
      renderExams();
    } catch (err) {
      alert(err.message || "删除失败");
    } finally {
      btn.disabled = false;
    }
  });

  $("exam-export").addEventListener("click", () => {
    if (!exams.length) return alert("还没有考核记录可导出");
    downloadCsv("考核成绩-" + bjToday() + ".csv",
      ["昵称", "QQ", "分数", "满分", "用时(秒)", "提交时间", "预览", "意见"],
      exams.map(x => [
        x.nickname || "", x.qq || "", x.score == null ? "" : x.score,
        x.total == null ? "" : x.total, x.durationSec || "",
        fmtLocal(x.submittedAt), x.preview ? "是" : "否", x.feedback || "",
      ]));
  });

  /* ============================================================
     导出工具
     ============================================================ */

  function bjToday() {
    const t = new Date(Date.now() + 8 * 3600 * 1000);
    return t.toISOString().slice(0, 10);
  }

  /* CSV 加 BOM，否则 Excel 打开中文会乱码 */
  function downloadCsv(filename, headers, rows) {
    const cell = v => {
      const raw = String(v == null ? "" : v);
      const s = /^\s*[=+@-]/.test(raw) ? "'" + raw : raw;
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const text = "\uFEFF" + [headers.map(cell).join(",")]
      .concat(rows.map(r => r.map(cell).join(",")))
      .join("\r\n");

    const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* AI 对话配置：密钥仅以写入参数传给本站，读取时只得到 hasKey。 */
  const fetchedModels = new Map();
  let ai = null;
  let dirty = false;
  const fields = $("ai-fields");
  const modelSelect = $("ai-model");
  const customModel = $("ai-model-custom");
  const provider = $("ai-provider");
  const baseUrl = $("ai-base");
  const apiKey = $("ai-key");
  const modelStatus = $("ai-model-status");
  const autoOn = $("auto-enabled");
  const openChat = $("ai-enabled");
  const preview = $("auto-preview");

  function aiMsg(text, failed = false) {
    $("ai-msg").textContent = text;
    if (failed) $("ai-msg").scrollIntoView({block:"nearest"});
    $("ai-msg").className = "auth-msg" + (failed ? " is-err" : "");
  }
  function updateActions() {
    $("ai-dirty").textContent = dirty ? "有未保存的更改，保存后才能试聊或群发" : "";
    $("ai-try").disabled = $("auto-generate").disabled = dirty || !ai?.hasKey;
    $("auto-send-now").disabled = dirty || !ai?.enabled || !preview.value.trim();
    $("ai-clear-key").disabled = !ai?.hasKey;
    autoOn.disabled = !openChat.checked;
  }
  function baseValue() {
    return baseUrl.value.trim().replace(/\/+$/, "").replace(/\/(?:chat\/completions|models)$/i, "");
  }
  function connection() {
    return { provider:provider.value, apiKey:apiKey.value.trim(),
      ...(provider.value === "custom" ? {baseUrl:baseValue()} : {}) };
  }
  function sameConnection() {
    return provider.value === ai.provider && (provider.value !== "custom" || baseValue() === ai.baseUrl);
  }
  function modelCacheKey() {
    return provider.value === "custom" ? "custom:" + baseValue() : provider.value;
  }
  function keyNote() {
    const saved = ai.hasKey && sameConnection();
    apiKey.placeholder = saved ? "已保存 · 留空不更换" : "填写所选服务商的密钥";
    $("ai-key-status").textContent = !saved && ai.hasKey
      ? "更换服务商或地址后请重新填入密钥。" : "服务器加密保存，不回显密钥。";
  }
  function fillModels(ids, selected = "") {
    const options = [...new Set(ids)].map(id => new Option(id, id));
    modelSelect.replaceChildren(...options, new Option("手动填写模型 ID…", ""));
    if (selected) modelSelect.value = ids.includes(selected) ? selected : "";
    customModel.value = modelSelect.value ? "" : selected;
    customModel.hidden = !!modelSelect.value;
  }
  function presets(selected) {
    const p = ai.providers.find(p => p.id === provider.value);
    $("ai-base-field").hidden = provider.value !== "custom";
    const ids = fetchedModels.get(modelCacheKey()) || p?.models || [];
    fillModels(selected ? [selected, ...ids] : ids, selected);
    modelStatus.textContent = provider.value === "custom"
      ? "自动拼接 /models 和 /chat/completions。服务商不提供列表时可手填模型 ID。"
      : "可获取账号的模型列表，请选择支持文本对话的模型。";
    keyNote();
  }
  const bjTime = ts => ts ? new Date(ts).toLocaleString("zh-CN", {
    timeZone:"Asia/Shanghai", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit", hour12:false,
  }) : "暂无";
  function showSchedule(s) {
    $("auto-last").textContent = "上次主动问候：" + bjTime(s.lastSent) + " · 今日自动尝试 " + s.attempts
      + " 次 · " + (s.next ? "最早下次：" + bjTime(s.next) : s.enabled ? "暂无符合条件的用户" : "主动问候已关闭") + (s.error ? " · " + s.error : "");
  }
  function showAi({config, status}) {
    ai = config;
    provider.replaceChildren(...ai.providers.map(p => new Option(p.name, p.id)));
    provider.value = ai.provider;
    if (!provider.value) provider.selectedIndex = 0;
    apiKey.value = "";
    baseUrl.value = ai.baseUrl || "";
    presets(ai.provider === provider.value ? ai.model : "");
    $("ai-persona").value = ai.persona;
    $("ai-rules").value = ai.rules;
    openChat.checked = ai.enabled;
    const a = ai.autoMessage;
    autoOn.checked = a.enabled;
    $("auto-prompt").value = a.prompt;
    $("auto-interval").value = a.intervalMinutes;
    $("auto-limit").value = a.dailyLimit;
    $("auto-start").value = a.quietStart;
    $("auto-end").value = a.quietEnd;
    $("ai-state").textContent = ai.enabled ? (a.enabled ? "用户对话 · 主动问候已开启" : "用户对话已开启") : "仅管理员试聊";
    $("ai-state").classList.toggle("active", ai.enabled);
    showSchedule(status);
    dirty = false;
    $("ai-answer").textContent = "";
    $("ai-answer").hidden = true;
    preview.value = "";
    updateActions();
  }
  async function aiTask(label, task, message = aiMsg) {
    fields.disabled = $("ai-reload").disabled = true;
    message(label);
    try { await task(); }
    catch (err) { message(err.message || "请求失败，请重试", true); }
    finally {
      fields.disabled = !ai;
      $("ai-reload").disabled = false;
    }
  }
  function aiPost(path, data) {
    return adminApi("/api/chat-" + path, {
      method: "POST", headers: {"Content-Type":"application/json"},
      body: JSON.stringify({revision:ai.revision, ...data}),
    });
  }
  function loadAiConfig() {
    return aiTask("正在读取设置…", async () => {
      showAi(await adminApi("/api/chat-config"));
      aiMsg("");
    });
  }
  for (const id of ["auto-start", "auto-end"]) {
    for (let i = 0; i < 24; i++) $(id).add(new Option(String(i).padStart(2, "0") + ":00", String(i)));
  }
  $("ai-reload").onclick = () => {
    if (!dirty || confirm("放弃未保存的设置，重新载入？")) loadAiConfig();
  };
  fields.addEventListener("input", e => {
    if (e.target === preview || e.target === $("ai-test")) return updateActions();
    if (e.target === apiKey) fetchedModels.delete(modelCacheKey());
    dirty = true;
    if (!openChat.checked) autoOn.checked = false;
    updateActions();
    aiMsg("");
  });
  provider.onchange = () => {
    apiKey.value = "";
    baseUrl.value = provider.value === "custom" ? ai.baseUrl || "" : "";
    presets(sameConnection() ? ai.model : "");
  };
  baseUrl.oninput = () => {
    apiKey.value = "";
    presets(sameConnection() ? ai.model : "");
  };
  baseUrl.onchange = () => { baseUrl.value = baseValue(); };
  modelSelect.onchange = () => {
    customModel.hidden = !!modelSelect.value;
    if (!customModel.hidden) customModel.focus();
  };
  $("ai-fetch-models").onclick = () => aiTask("正在获取模型…", async () => {
    const {models} = await aiPost("models", connection());
    const selected = modelSelect.value || customModel.value.trim();
    fetchedModels.set(modelCacheKey(), models);
    fillModels(models, models.includes(selected) ? selected : "");
    if (modelSelect.value !== selected) dirty = true;
    updateActions();
    modelStatus.textContent = "已获取 " + models.length + " 个模型，请选择支持文本对话的模型。";
  }, text => { modelStatus.textContent = text; });

  $("ai-save").onclick = () => {
    const enabling = openChat.checked && !ai.enabled;
    const starting = autoOn.checked && !ai.autoMessage.enabled;
    if ((enabling || starting) && !confirm("将开放登录用户的对话接口" +
        (autoOn.checked ? "并不定时向活跃用户单独发送问候" : "") + "，可能产生 API 费用。确定保存？")) return;
    if (ai.hasKey && !sameConnection() && !confirm("更换服务商或地址将清除原密钥，确定保存？")) return;
    aiTask("正在保存…", async () => {
      showAi(await aiPost("config", {
        ...connection(), enabled:openChat.checked, model:modelSelect.value || customModel.value.trim(),
        persona:$("ai-persona").value, rules:$("ai-rules").value,
        autoMessage:{
          enabled:autoOn.checked, prompt:$("auto-prompt").value, intervalMinutes:$("auto-interval").valueAsNumber,
          dailyLimit:$("auto-limit").valueAsNumber, quietStart:Number($("auto-start").value), quietEnd:Number($("auto-end").value),
        },
      }));
      aiMsg("设置已保存。");
    });
  };
  $("ai-clear-key").onclick = () => {
    if (!confirm("清除已保存的 API Key，关闭对话和自动消息，并放弃未保存的更改？")) return;
    aiTask("正在清除…", async () => {
      showAi(await aiPost("config", {clearKey:true}));
      aiMsg("密钥已清除，对话和自动发送已关闭。");
    });
  };
  $("ai-try").onclick = () => aiTask("正在试聊…", async () => {
    $("ai-answer").hidden = true;
    const result = await aiPost("preview", {text:$("ai-test").value});
    $("ai-answer").textContent = result.text;
    $("ai-answer").hidden = false;
    aiMsg("");
  });
  $("ai-test").onkeydown = e => {
    if (e.key === "Enter" && !e.isComposing) $("ai-try").click();
  };
  $("auto-generate").onclick = () => aiTask("正在生成预览…", async () => {
    preview.value = (await aiPost("preview", {greeting:true})).text;
    updateActions();
    aiMsg("预览已生成，尚未群发。");
  });
  $("auto-send-now").onclick = () => {
    if (!confirm("立即发送给所有有对话权限的用户？\n\n" + preview.value.trim())) return;
    aiTask("正在群发…", async () => {
      const result = await aiPost("broadcast", {text:preview.value.trim(), confirm:true});
      preview.value = "";
      updateActions();
      showSchedule(result.status);
      aiMsg("已发送到站内对话。");
    });
  };

  /* 诊断 */
  async function loadDiag() {
    const d = await adminApi("/api/auth-admin?diag=1");
    const g = d.diag || {};
    $("dg-secret").textContent = g.secretExists
      ? "存在（" + (g.secretLength || 0) + " 位）"
      : "不存在 —— 所有登录都会失效";
    $("dg-secret-at").textContent = fmtLocal(g.secretCreatedAt);
    $("dg-counter").textContent = g.counterLastSid != null ? "lastSid = " + g.counterLastSid : "—";
    $("dg-now").textContent = fmtLocal(g.serverNow);
  }

  $("dg-refresh").addEventListener("click", () => loadDiag().catch(err => alert(err.message)));

  $("dg-recount").addEventListener("click", async () => {
    if (!confirm("按现有号段重算游标？删过号之后可以用，避免下次发号跳号。")) return;
    try {
      const r = await adminApi("/api/auth-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "recount" }),
      });
      alert("已重算，lastSid = " + r.lastSid);
      loadDiag().catch(() => {});
      loadStats().catch(() => {});
    } catch (err) {
      alert(err.message || "重算失败");
    }
  });

  /* ============================================================
     启动
     ============================================================ */

  async function loadAll() {
    /* 每块互不依赖，挂了哪块只影响自己 */
    loadStats().catch(err => { $("admin-updated").textContent = err.message; });
    loadSubs().catch(err => { $("sub-count").textContent = err.message; });
    loadAccounts().catch(err => { $("acct-count").textContent = err.message; });
    loadPosts(false).catch(err => { $("post-count").textContent = err.message; });
    loadExams().catch(err => { $("exam-count").textContent = err.message; });
    loadDiag().catch(() => {});
    loadAiConfig().catch(() => {});
  }

  showLogin();
  window.addEventListener("pagehide", () => {
    credential = "";
    $("admin-token").value = "";
    apiKey.value = "";
    showLogin();
  });
  window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
})();
