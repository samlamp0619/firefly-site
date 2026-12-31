// Manual announcements are public to chat users. Automatic messages are per-account only.
import { randomInt, randomUUID } from "node:crypto";
import { db } from "./store.js";
import { atomic, beijing, ChatError, checkRevision, complete, day, field, loadConfig, read, write } from "./chat-ai.mjs";

const STATE = "direct-broadcasts.json";
const MINUTE = 60000, DAY = 86400000, WEEK = 7 * DAY;
const state = () => read("chat", STATE) || { items: [], attempts: 0 };
const attempts = (s, now) => day(s.lastAttempt || 0) === day(now) ? s.attempts : 0;
const key = uid => "greeting/" + uid + ".json";
const context = uid => read("chat", "ctx/" + uid + ".json");
const midnight = ts => Date.parse(day(ts) + "T00:00:00+08:00");
export const inFlight = new Set();
// 单进程、滚动一分钟窗口。按已登录账号限流，不把个人密钥计入站点每日配额。
const recent = new Map();
export function reserveChat(uid, kind) {
  if (inFlight.has(uid)) throw new ChatError("前一个请求尚未结束", 409);
  if (inFlight.size >= 10) throw new ChatError("对话服务繁忙，请稍后再试", 429);
  const now = Date.now(), id = kind + ":" + uid;
  const times = (recent.get(id) || []).filter(ts => ts > now - MINUTE);
  const limit = kind === "models" ? 3 : 10;
  if (times.length >= limit) {
    const seconds = Math.ceil((times[0]+MINUTE-now)/1000);
    throw new ChatError("操作太频繁，请在 " + seconds + " 秒后再试", 429);
  }
  recent.set(id, [...times, now]);
  inFlight.add(uid);
}
setInterval(() => {
  const cutoff = Date.now() - MINUTE;
  for (const [id, times] of recent) if (times.at(-1) <= cutoff) recent.delete(id);
}, MINUTE).unref();

function resumeTime(ts, {quietStart: start, quietEnd: end}) {
  const hour = Number(beijing(ts).slice(11, 13));
  const quiet = start < end ? hour >= start && hour < end : start !== end && (hour >= start || hour < end);
  if (!quiet) return ts;
  return midnight(ts) + (end + (hour >= end ? 24 : 0)) * 3600000;
}
function next(cfg, s, now) {
  const a = cfg.autoMessage;
  if (!cfg.enabled || !cfg.sealed || !a.enabled) return null;
  const due = Math.max(cfg.savedAt, s.lastAttempt || 0) + a.intervalMinutes * MINUTE;
  return resumeTime(Math.max(now, due, (s.lastSent || 0) + MINUTE,
    attempts(s, now) >= a.dailyLimit ? midnight(now) + DAY : 0), a);
}

// Called inside the successful chat-send transaction. Only a new user exchange
// creates a pending invitation. Reading a message never re-arms it.
export function recordRound(uid, cfg, previous, now) {
  const old = read("chat", key(uid));
  const round = Number(previous.round) || 1;
  const same = previous.contextId === cfg.contextId;
  const last = Date.parse(previous.updatedAt);
  // For legacy accounts only the last successful timestamp is known precisely.
  const times = same && old?.round === round && old.contextId === cfg.contextId ? old.times :
    (same && previous.count > 0 && last <= now ? [last] : []);
  const recent = [...times.filter(t => t > now-WEEK && t <= now), now].slice(-3);
  const lastSent = old?.lastSent || 0;
  let due = null;
  if (recent.length === 3) {
    const idle = now + randomInt(120,361) * MINUTE;
    const allowed = Math.max(idle, lastSent ? midnight(lastSent) + DAY : 0);
    const awake = resumeTime(allowed, cfg.autoMessage);
    due = awake + (awake === idle ? 0 : randomInt(1,61)*MINUTE);
  }
  write("chat", key(uid), {round, contextId:cfg.contextId, times:recent, due, lastSent});
}
function current(g, cfg, ctx) {
  return g && ctx && ctx.round === g.round && g.contextId === cfg.contextId && ctx.contextId === cfg.contextId;
}
export function greeting(uid, cfg, ctx = context(uid)) {
  const g = read("chat", key(uid));
  return current(g,cfg,ctx) ? g.item : null;
}
export function markSeen(uid, cfg, id) {
  atomic(() => {
    const g = read("chat", key(uid));
    if (!current(g,cfg,context(uid)) || !g.item || g.item.id !== id || g.item.read) return;
    g.item.read = true;
    write("chat",key(uid),g);
  });
}
export function inbox(uid, cfg, since, noticeOnly, now = Date.now()) {
  const item = greeting(uid, cfg);
  const unread = item && !item.read && now - item.ts < DAY;
  if (noticeOnly) {
    const notify = unread && cfg.autoMessage.enabled && resumeTime(now,cfg.autoMessage) === now;
    return {noticeOnly:true, items: notify ? [{id:item.id, ts:item.ts}] : []};
  }
  const items = broadcasts(since);
  if (item && item.ts > since) items.push(item);
  return {items:items.sort((a,b) => a.ts-b.ts), unreadId:unread ? item.id : null};
}

// Only small activity records in this indexed prefix are considered, never the chat transcripts.
const pending = db.prepare(`SELECT key, value FROM blobs WHERE store='chat' AND key GLOB 'greeting/*.json'
  AND updated >= ? AND json_extract(value,'$.due') IS NOT NULL
  ORDER BY json_extract(value,'$.due'), key`);
function eligible(uid, g, cfg, now) {
  if (!g?.due || g.item || inFlight.has(uid) || g.times.length !== 3 ||
      g.times[0] <= now - WEEK || day(g.lastSent || 0) === day(now)) return false;
  const user = read("users", "users/" + uid + ".json");
  if (!user || user.chatPaused) return false;
  const ctx = context(uid);
  return current(g,cfg,ctx) && Date.parse(ctx.updatedAt) === g.times[2] &&
    (!user.pwdAt || Number(user.pwdAt) <= g.times[2]);
}
function candidate(cfg, now) {
  for (const row of pending.all(now-WEEK)) {
    const uid = row.key.slice("greeting/".length,-5);
    const g = JSON.parse(row.value);
    if (eligible(uid,g,cfg,now)) return {uid,g};
  }
}
export function scheduleStatus(cfg, now = Date.now()) {
  const s = state(), earliest = next(cfg,s,now);
  const pick = earliest && candidate(cfg,now);
  const due = pick && resumeTime(Math.max(earliest,pick.g.due),cfg.autoMessage);
  return { lastSent:s.lastAuto || null, lastAttempt:s.lastAttempt || null, enabled:earliest !== null,
    error:s.revision === cfg.revision ? s.error : "", attempts:attempts(s,now),
    next:due && due < pick.g.times[0] + WEEK ? due : null };
}
export function broadcasts(since) {
  return state().items.filter(item => item.kind === "manual" && item.ts > since);
}
export function sendManual(body) {
  return atomic(() => {
    const cfg = loadConfig();
    checkRevision(cfg,body);
    if (!cfg.enabled || body.confirm !== true) throw new ChatError("请先开放对话并确认发送",403);
    const s = state(), ts = Date.now();
    if (ts - (s.lastSent || 0) < MINUTE) throw new ChatError("刚刚已发送，请一分钟后再试",429);
    const item = {id:randomUUID(),ts,text:field(body.text,500,"广播"),kind:"manual"};
    s.items = [...s.items,item].slice(-20);
    s.lastSent = ts;
    write("chat",STATE,s);
    return item;
  });
}
export function generateGreeting(cfg, now = Date.now()) {
  return complete(cfg, cfg.autoMessage.prompt + "\n当前北京时间：" + beijing(now).slice(0,16).replace("T"," "), [], true);
}

let running = false;
export async function tick(clock = Date.now) {
  if (running) return;
  const now = clock(), cfg = loadConfig();
  if (next(cfg,state(),now) !== now) return;
  running = true;
  try {
    const picked = atomic(() => {
      const s = state();
      if (next(cfg,s,now) !== now || loadConfig().revision !== cfg.revision) return;
      const pick = candidate(cfg,now);
      if (!pick || pick.g.due > now || pick.g.times[2] > now-120*MINUTE) return;
      // Reserve the global attempt before contacting the model, even if the process restarts.
      s.attempts = attempts(s,now)+1;
      Object.assign(s,{lastAttempt:now,revision:cfg.revision,error:""});
      write("chat",STATE,s);
      return pick;
    });
    if (!picked) return;
    let text, error;
    try { text = await generateGreeting(cfg,now); }
    catch (e) { error = e instanceof ChatError ? e.message : "自动生成失败"; }
    atomic(() => {
      const s = state(), done = clock(), {uid,g} = picked;
      if (loadConfig().revision !== cfg.revision || s.lastAttempt !== now) return;
      const live = read("chat",key(uid));
      if (live?.due !== g.due || live.times[2] !== g.times[2] || !eligible(uid,live,cfg,done))
        error = "对话状态已变化，本次跳过";
      if (resumeTime(done,cfg.autoMessage) !== done || day(done) !== day(now)) error = "进入免打扰时段或跨日，本次跳过";
      if (done - (s.lastSent || 0) < MINUTE) error = "刚刚已发送，本次跳过";
      if (error) return write("chat",STATE,{...s,error});
      live.due = null;
      live.lastSent = done;
      live.item = {id:randomUUID(),ts:done,text,kind:"greeting",read:false};
      write("chat",key(uid),live);
      write("chat",STATE,{...s,lastSent:done,lastAuto:done});
    });
  } finally { running = false; }
}
export function startSchedule() {
  setInterval(() => tick().catch(() => console.error("[AI] 定时消息检查失败")), MINUTE).unref();
  console.log("[AI] 活跃用户问候调度器已启动");
}
