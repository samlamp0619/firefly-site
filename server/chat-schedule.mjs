// 站内广播；读取消息没有生成或扣费副作用。每分钟检查，停机期间不追补。
import { randomUUID } from "node:crypto";
import { atomic, beijing, ChatError, checkRevision, complete, day, field, loadConfig, read, write } from "./chat-ai.mjs";

const STATE = "direct-broadcasts.json";
const MINUTE = 60000;
const state = () => read("chat", STATE) || { items: [], attempts: 0 };
const attempts = (s, now) => day(s.lastAttempt || 0) === day(now) ? s.attempts : 0;
function resumeTime(ts, {quietStart: start, quietEnd: end}) {
  const hour = Number(beijing(ts).slice(11, 13));
  const quiet = start < end ? hour >= start && hour < end : start !== end && (hour >= start || hour < end);
  if (!quiet) return ts;
  return Date.parse(day(ts) + "T00:00:00+08:00") + (end + (hour >= end ? 24 : 0)) * 3600000;
}
function next(cfg, s, now) {
  const a = cfg.autoMessage;
  if (!cfg.enabled || !cfg.sealed || !a.enabled) return null;
  const due = Math.max(cfg.savedAt, s.lastAttempt || 0) + a.intervalMinutes * MINUTE;
  const tomorrow = Date.parse(day(now) + "T00:00:00+08:00") + 86400000;
  return resumeTime(Math.max(now, due, attempts(s, now) >= a.dailyLimit ? tomorrow : 0), a);
}
export function scheduleStatus(cfg, now = Date.now()) {
  const s = state();
  return { lastSent: s.lastSent || null, lastAttempt: s.lastAttempt || null,
    error: s.revision === cfg.revision ? s.error : "", attempts: attempts(s, now), next: next(cfg, s, now) };
}
export function broadcasts(since) {
  return state().items.filter(item => item.ts > since);
}
function append(s, text, kind, now) {
  const item = { id: randomUUID(), ts: Math.max(now, (s.items.at(-1)?.ts || 0) + 1), text, kind };
  s.items = [...s.items, item].slice(-20);
  s.lastSent = item.ts;
  write("chat", STATE, s);
  return item;
}
export function sendManual(body) {
  return atomic(() => {
    const cfg = loadConfig();
    checkRevision(cfg, body);
    if (!cfg.enabled || body.confirm !== true) throw new ChatError("请先开放对话并确认发送", 403);
    const s = state();
    if (Date.now() - (s.lastSent || 0) < MINUTE) throw new ChatError("刚刚已发送，请一分钟后再试", 429);
    return append(s, field(body.text, 500, "广播"), "manual", Date.now());
  });
}
export function generateGreeting(cfg, now = Date.now()) {
  return complete(cfg, cfg.autoMessage.prompt + "\n当前北京时间：" + beijing(now).slice(0, 16).replace("T", " "), [], true);
}
let running = false;
export async function tick(clock = Date.now) {
  if (running) return;
  const now = clock();
  const cfg = loadConfig();
  if (!cfg.autoMessage.enabled || !cfg.enabled) return;
  running = true;
  try {
    // 先在事务中占用一个发送名额；服务商失败或服务重启也不能反复计费。
    const claimed = atomic(() => {
      const s = state();
      if (next(cfg, s, now) !== now || loadConfig().revision !== cfg.revision) return false;
      s.attempts = attempts(s, now) + 1;
      Object.assign(s, {lastAttempt: now, revision: cfg.revision, error: ""});
      write("chat", STATE, s);
      return true;
    });
    if (!claimed) return;
    let text, error;
    try { text = await generateGreeting(cfg, now); }
    catch (e) { error = e instanceof ChatError ? e.message : "自动生成失败"; }
    atomic(() => {
      const s = state(), current = loadConfig(), done = clock();
      if (current.revision !== cfg.revision || !current.enabled || !current.autoMessage.enabled || s.lastAttempt !== now) return;
      if (resumeTime(done, cfg.autoMessage) !== done || day(done) !== day(now)) error = "已进入免打扰时段或跨日，本次跳过";
      if (done - (s.lastSent || 0) < MINUTE) error = "刚刚已发送，本次跳过";
      if (error) write("chat", STATE, { ...s, error });
      else append(s, text, "auto", done);
    });
  } finally { running = false; }
}
export function startSchedule() {
  setInterval(() => tick().catch(() => console.error("[AI] 定时消息检查失败")), MINUTE).unref();
}
