import { onRequestGet as getAuth } from "./auth-me.js";

// Caddy forward_auth only forwards 2xx. Never return auth-me's 200/guest
// or its private profile fields to a game request.
async function checkSession(context, returnPage) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  let state;
  try {
    const response = await getAuth(context);
    if (response.ok) state = await response.json();
    const expired = response.headers.get("set-cookie");
    if (expired) headers.set("Set-Cookie", expired);
  } catch { /* an unavailable session store is not a logout */ }
  if (!state?.ok || state.transient || typeof state.loggedIn !== "boolean") {
    return new Response("暂时无法确认登录状态，请稍后刷新重试。", {
      status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  if (state.loggedIn) return Response.json({ ok: true }, { headers });
  if (returnPage) {
    headers.set("Location", "/profile.html?next=" + encodeURIComponent(returnPage));
    return new Response(null, { status: 303, headers });
  }
  return Response.json({ ok: false, error: "请先登录 Samlamp 账号" }, { status: 401, headers });
}

export function onRequestGet(context) {
  const uri = context.request.headers.get("X-Forwarded-Uri") || "";
  const [path, query] = uri.split("?", 2);
  if (path === "/xjyt.html") return checkSession(context, "xjyt.html");
  if (["/bengyiba", "/bengyiba/", "/bengyiba/index.html"].includes(path)) {
    // Never forward an arbitrary return URL; keep only a well-formed invitation.
    const code = new URLSearchParams(query).get("challenge");
    const invite = /^BY1-\d{1,10}-[ENH][A-Z0-9]{4}$/i.test(code) ? "?challenge=" + code : "";
    return checkSession(context, "bengyiba/" + invite);
  }
  return checkSession(context, false);
}

// Existing clients can still check their session without any request body.
export function onRequestPost(context) {
  return checkSession(context, false);
}
