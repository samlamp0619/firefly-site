import { adminRoute } from "../chat-http.js";
import { listModels } from "../../server/chat-ai.mjs";

export const onRequestPost = adminRoute(async body => ({ models: await listModels(body) }));
