import { json, userRoute } from "../chat-http.js";
import { read, write } from "../../server/chat-ai.mjs";

// 即使对话被暂停或关闭，也允许用户清除上下文，不重置当日额度。
export const onRequestPost = userRoute(({uid}) => {
  const key = "ctx/" + uid + ".json";
  const round = (Number(read("chat", key)?.round) || 1) + 1;
  write("chat", key, { round, count: 0, messages: [], updatedAt: new Date().toISOString() });
  return json({ ok:true, round });
}, {clear:true});
