import { bodyOf, adminRoute, userRoute, json } from "../chat-http.js";
import { inbox, markSeen, scheduleStatus, sendManual } from "../../server/chat-schedule.mjs";
import { loadConfig } from "../../server/chat-ai.mjs";

export const onRequestGet = userRoute(({request,uid,cfg}) => {
  const query = new URL(request.url).searchParams;
  return json({ok:true,...inbox(uid,cfg,Number(query.get("since")) || 0,query.get("notice")==="1")});
});
export const onRequestPut = userRoute(async ({request,uid,cfg}) => {
  const body = await bodyOf(request);
  markSeen(uid,cfg,body.id);
  return json({ok:true});
});
export const onRequestPost = adminRoute(body => ({ item: sendManual(body), status: scheduleStatus(loadConfig()) }));
