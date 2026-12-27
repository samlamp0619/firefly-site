import { adminRoute } from "../chat-http.js";
import { adminConfig, loadConfig, saveConfig } from "../../server/chat-ai.mjs";
import { scheduleStatus } from "../../server/chat-schedule.mjs";

function view(cfg) {
  return { config: adminConfig(cfg), status: scheduleStatus(cfg) };
}

export const onRequestGet = adminRoute(() => view(loadConfig()));
export const onRequestPost = adminRoute(body => view(saveConfig(body)));
