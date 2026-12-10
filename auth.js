/* 账号状态：全站唯一的登录状态来源
 * ============================================================
 * 会话就是一个签名 Cookie（HttpOnly，JS 读不到也改不了），
 * 所以这里不存任何凭据，每次打开页面问一次 /api/auth-me。
 *
 * 这个文件只负责三件事：
 *   1. 查一次会话，广播出去（window.__auth + auth:change 事件）
 *   2. 左下角徽标显示「登录」或「SID 00001」
 *   3. 点徽标跳到设置页
 *
 * 登录 / 注册 / 退出的表单在个人中心（profile.html），由 profile.js 处理。
 * 以前三个页面各塞一份弹窗，登录状态还要在社区的 chat 里同步，
 * 现在集中到个人中心，页面里只剩这一个状态灯。
 * ============================================================
 */
(() => {
  "use strict";

  const badge = document.getElementById("sid-badge");
  const label = document.getElementById("sid-badge-label");
  const value = document.getElementById("sid-badge-value");

  let me = null;

  /* ---------- 广播 ---------- */

  function publish() {
    const state = me
      ? {
          loggedIn: true,
          uid: me.uid || "",
          sid: me.sid || "",
          username: me.username || "",
          email: me.email || "",
          qq: me.qq || "",
          avatar: me.avatar || "",
          verified: !!me.verified,
        }
      : { loggedIn: false, uid: "", sid: "", username: "", email: "", qq: "", avatar: "", verified: false };
    window.__auth = state;
    document.dispatchEvent(new CustomEvent("auth:change", { detail: state }));
  }

  function setState(next) {
    me = next;
    unread = 0;
    renderBadge();
    publish();
    refreshUnread();
  }

  /* ---------- 未读消息红点 ---------- */

  let dot = null;
  let unread = 0;

  /* 红点用 JS 插进徽标里，不用改五个页面的 HTML */
  function ensureDot() {
    if (!badge) return null;
    if (dot && dot.isConnected) return dot;
    dot = badge.querySelector(".sid-badge-dot");
    if (!dot) {
      dot = document.createElement("b");
      dot.className = "sid-badge-dot";
      dot.hidden = true;
      badge.appendChild(dot);
    }
    return dot;
  }

  function paintDot() {
    const d = ensureDot();
    if (!d) return;
    if (me && unread > 0) {
      d.hidden = false;
      /* 三位数就撑破胶囊了，超过 99 一律显示省略号 */
      d.textContent = unread > 99 ? "…" : String(unread);
      d.title = unread + " 条未读消息";
      if (badge) badge.title = "已登录：" + (me.username || "") + "，" + unread + " 条新消息";
    } else {
      d.hidden = true;
    }
  }

  async function refreshUnread() {
    if (!me) { unread = 0; paintDot(); return; }
    try {
      const res = await fetch("/api/notices", { credentials: "same-origin", cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (data && data.ok) {
        unread = Number(data.unread) || 0;
        paintDot();
      }
    } catch { /* 拉不到就先维持原样，下次可见时再试 */ }
  }

  /* ---------- 左下角徽标 ---------- */

  let avatarEl = null;

  /* 头像圆用 JS 插进去，不用改五个页面的 HTML */
  function ensureAvatar() {
    if (!badge) return null;
    if (avatarEl && avatarEl.isConnected) return avatarEl;
    avatarEl = badge.querySelector(".sid-badge-avatar");
    if (!avatarEl) {
      avatarEl = document.createElement("span");
      avatarEl.className = "sid-badge-avatar";
      avatarEl.hidden = true;
      badge.insertBefore(avatarEl, badge.firstChild);
    }
    return avatarEl;
  }

  function renderBadge() {
    if (!badge || !label || !value) return;
    const av = ensureAvatar();

    if (me && me.sid) {
      badge.classList.add("is-signed-in");
      badge.title = "已登录：" + (me.username || "") + "，点开个人中心";

      if (av) {
        av.hidden = false;
        if (me.avatar) {
          av.innerHTML = '<img src="' + String(me.avatar).replace(/"/g, "&quot;") + '" alt="" />';
        } else {
          av.textContent = String(me.username || "我").slice(0, 1);
        }
      }

      label.textContent = "SID";
      value.textContent = me.sid;
      value.hidden = false;
    } else {
      badge.classList.remove("is-signed-in");
      badge.title = "登录 / 个人中心";
      if (av) { av.hidden = true; av.innerHTML = ""; }
      label.textContent = "登录";
      value.hidden = true;
    }
  }

  if (badge) {
    badge.addEventListener("click", () => {
      /* 已经在个人中心页本身，别自己跳自己 */
      if (document.body.dataset.page === "profile") return;

      /* 有侧栏就呼出侧栏（未登录时里面是登录表单） */
      if (window.DSH_PANEL && window.DSH_PANEL.open) {
        if (window.DSH_PANEL.isOpen) window.DSH_PANEL.close();
        else window.DSH_PANEL.open();
        return;
      }

      /* 没引入 panel.js 的页面退回跳页 */
      const next = encodeURIComponent(location.pathname.split("/").pop() || "index.html");
      location.href = "profile.html?next=" + next;
    });
  }

  /* ---------- 对外接口（设置页用） ---------- */

  window.DSH_AUTH = {
    get user() { return me; },
    /* 设置页登录成功、换头像之后调用，把状态同步到全站 */
    apply(user) {
      setState(user
        ? {
            uid: user.uid || (me ? me.uid : "") || "",
            username: user.username || "",
            sid: user.sid || "",
            email: user.email || "",
            qq: user.qq || "",
            avatar: user.avatar || "",
            verified: !!user.verified,
          }
        : null);
    },
    refresh() { return check(); },
    /* 设置页读完消息后调 set(0) 把红点清掉，不用等下一次轮询 */
    notices: {
      get unread() { return unread; },
      refresh: refreshUnread,
      set(n) { unread = Math.max(0, Number(n) || 0); paintDot(); },
    },
  };

  /* ---------- 查会话 ---------- */

  async function check() {
    try {
      const res = await fetch("/api/auth-me", { credentials: "same-origin", cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      /* transient 表示服务端这次没验成（存储抖动），不代表登录失效 */
      if (data && data.transient) return;
      if (data && data.loggedIn) {
        setState({
          uid: data.uid || "",
          username: data.username || "",
          sid: data.sid || "",
          email: data.email || "",
          qq: data.qq || "",
          avatar: data.avatar || "",
          verified: !!data.verified,
        });
      } else {
        setState(null);
      }
    } catch { /* 接口挂了就当没登录 */ }
  }

  /* ---------- 初始化 ---------- */

  setState(null);     // 先广播「未登录」，订阅方立刻能渲染正确形态
  check();

  /* 标签页重新可见时复查：用户在别处登出 / Cookie 被清掉，界面能跟上。
     只是同步，不会主动踢人。 */
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    if (document.body.dataset.page === "settings") return;   // 设置页有自己的一套
    check();
  });
})();
