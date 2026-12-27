import { adminRoute, userRoute, json } from "../chat-http.js";
import { broadcasts, scheduleStatus, sendManual } from "../../server/chat-schedule.mjs";
import { loadConfig } from "../../server/chat-ai.mjs";

export const onRequestGet = userRoute(({request}) => {
  const since = Number(new URL(request.url).searchParams.get("since")) || 0;
  return json({ ok: true, items: broadcasts(since) });
});
export const onRequestPost = adminRoute(body => ({ item: sendManual(body), status: scheduleStatus(loadConfig()) }));
