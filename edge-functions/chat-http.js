import { validAdminToken } from "./api/auth-admin.js";
import { onRequestGet as authMe } from "./api/auth-me.js";
import { ChatError, loadConfig, read } from "../server/chat-ai.mjs";

export function json(obj, status = 200) {
  return Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
}
export async function bodyOf(request) {
  if (!/^application\/json\b/i.test(request.headers.get("content-type") || "")) throw new ChatError("请使用 JSON 格式", 415);
  const text = await request.text();
  if (text.length > 32768) throw new ChatError("请求过长", 413);
  let body;
  try { body = JSON.parse(text); } catch {}
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ChatError("请求格式无效");
  return body;
}
export function adminRoute(fn) {
  return async ({request}) => {
    const token = /^Bearer (\S{1,512})$/i.exec(request.headers.get("authorization") || "")?.[1];
    if (!await validAdminToken(token)) return json({ok:false, error:"请验证管理员身份"}, 401);
    try {
      const body = request.method === "POST" ? await bodyOf(request) : {};
      return json({ok:true, ...await fn(body)});
    } catch (e) {
      if (e instanceof ChatError) return json({ok:false, error:e.message}, e.status);
      return json({ok:false, error:"AI 配置服务暂时不可用"}, 500);
    }
  };
}
export function userRoute(fn, {clear = false} = {}) {
  return async context => {
    try {
      const cfg = loadConfig();
      if (!clear && (!cfg.enabled || !cfg.sealed)) throw new ChatError("对话暂未开放", 403);
      const {loggedIn, uid} = await (await authMe(context)).json();
      const user = loggedIn && read("users", "users/" + uid + ".json");
      if (!user) throw new ChatError("请重新登录", 401);
      if (!clear && user.chatPaused) throw new ChatError("管理员已暂停此账号的对话权限", 403);
      const {request} = context;
      const body = request.method === "POST" ? await bodyOf(request) : {};
      return await fn({request, cfg, uid, user, body});
    } catch (e) {
      if (e instanceof ChatError) return json({ok:false, error:e.message}, e.status);
      return json({ok:false, error:"对话暂时不可用"}, 500);
    }
  };
}
