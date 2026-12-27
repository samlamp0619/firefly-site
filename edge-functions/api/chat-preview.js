import { adminRoute } from "../chat-http.js";
import { checkRevision, complete, field, loadConfig } from "../../server/chat-ai.mjs";
import { generateGreeting } from "../../server/chat-schedule.mjs";

// 单轮试聊，不读写用户上下文，也不加入广播列表。
export const onRequestPost = adminRoute(async body => {
  const cfg = loadConfig();
  checkRevision(cfg, body);
  const text = body.greeting === true ? await generateGreeting(cfg) : await complete(cfg, field(body.text, 500, "试聊内容"));
  checkRevision(loadConfig(), body);
  return { text };
});
