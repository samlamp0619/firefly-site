import { json, userRoute } from "../chat-http.js";
import { ChatError, day, providerOptions, read } from "../../server/chat-ai.mjs";
import { loadPersonal, personalModels, personalView, updatePersonal } from "../../server/chat-personal.mjs";
import { inFlight, reserveChat } from "../../server/chat-schedule.mjs";
import { chatPolicy } from "./chat-send.js";

const available = ({cfg,user}) => !!(cfg.enabled && cfg.sealed && !user.chatPaused);
function view(context, p) {
  const {uid,user} = context;
  const {limit} = chatPolicy(user);
  const used = Number(read("chat", "quota/" + uid + "-" + day(Date.now()) + ".json")?.count) || 0;
  return json({ok:true, uid, config:personalView(p), providers:providerOptions(), available:available(context),
    siteRemaining:Math.max(0,limit-used)});
}

// 与清空聊天记录一样，站点关闭或账号暂停时仍可查看状态、停用和删除。
export const onRequestGet = userRoute(ctx => view(ctx, loadPersonal(ctx.uid)), {clear:true});
export const onRequestPost = userRoute(async ctx => {
  const {uid,body} = ctx;
  if (body.uid !== uid) throw new ChatError("账号已切换，请刷新后重试", 409);
  if (body.action === "enable" || body.action === "models") {
    if (!available(ctx)) throw new ChatError("当前账号暂时无法使用对话", 403);
    if (body.acceptRisk !== true) throw new ChatError("请先确认个人 API Key 的使用风险");
    if (inFlight.has(uid)) throw new ChatError("前一个请求尚未结束", 409);
    if (body.action === "models") {
      reserveChat(uid, "models");
      try { return json({ok:true, models:await personalModels(ctx)}); }
      finally { inFlight.delete(uid); }
    }
  }
  return view(ctx, updatePersonal(ctx));
}, {clear:true});
