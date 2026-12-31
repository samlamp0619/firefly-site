// POST /api/chat-send { text }。直接返回文本；不写聊天桥队列。
import { json, userRoute } from "../chat-http.js";
import { atomic, ChatError, complete, day, field, loadConfig, read, write } from "../../server/chat-ai.mjs";
import { reviewChat } from "../../server/review.mjs";

import { greeting, inFlight, recordRound } from "../../server/chat-schedule.mjs";
export function chatPolicy(user) {
  const verified = !!user?.verified;
  return { verified, paused: user?.chatPaused === true, limit: verified ? 300 : 15 };
}

export const onRequestPost = userRoute(async ({cfg, uid, user, body}) => {
  if (body.files?.length) throw new ChatError("暂时只支持文字对话");
  const text = field(body.text, 500, "消息");
  if (inFlight.has(uid)) throw new ChatError("上一条消息还在回复中", 409);
  const {limit, verified} = chatPolicy(user);
  const today = day(Date.now());
  const quotaKey = "quota/" + uid + "-" + today + ".json";
  const ctxKey = "ctx/" + uid + ".json";
  const used = Number(read("chat", quotaKey)?.count) || 0;
  if (used >= limit) return json({ok:false, error:"今天的额度用完了，明天 0 点恢复", limit, verified, remaining:0}, 429);
  inFlight.add(uid);
  try {
    const ctx = read("chat", ctxKey) || {};
    const round = Number(ctx.round) || 1;
    const fresh = ctx.contextId === cfg.contextId && Date.now() - Date.parse(ctx.updatedAt) < 86400000;
    const history = fresh && Array.isArray(ctx.messages) ? ctx.messages.slice(-24) : [];
    const hello = greeting(uid,cfg,ctx);
    if (hello && Date.now() - hello.ts < 86400000) history.push({role:"assistant",content:hello.text});
    function checkCurrent() {
      const current = read("users", "users/" + uid + ".json");
      if (!current || current.chatPaused || current.pwdAt !== user.pwdAt || loadConfig().revision !== cfg.revision ||
          (Number(read("chat", ctxKey)?.round) || 1) !== round)
        throw new ChatError("对话状态已变更，请重试", 409);
    }
    // 沿用站点独立的可选内容审核；审核密钥不用于对话模型。
    const review = await reviewChat(text);
    if (review.ok && !review.allow) {
      return json({ok:true, text:"【萨姆·防御协议】请调整一下措辞，我们换个话题吧。", blocked:true, remaining:limit-used, limit, verified});
    }
    checkCurrent();
    let reply;
    try { reply = await complete(cfg, text, history); }
    catch { throw new ChatError("暂时没收到回复，请稍后再试", 502); }
    atomic(() => {
      checkCurrent();
      const updatedAt = new Date().toISOString();
      history.push({role:"user", content:text}, {role:"assistant", content:reply});
      write("chat", ctxKey, {
        round, count: (fresh ? Number(ctx.count) || 0 : 0) + 1, contextId: cfg.contextId,
        messages: history.slice(-24), updatedAt,
      });
      recordRound(uid,cfg,ctx,Date.parse(updatedAt));
      write("chat", quotaKey, {count: used+1, day:today, updatedAt});
    });
    return json({ok:true, text:reply, remaining:limit-used-1, limit, verified});
  } finally { inFlight.delete(uid); }
});
