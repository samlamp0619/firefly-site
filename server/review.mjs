/**
 * 内容审查：把一段用户发言丢给 DeepSeek，判它违不违规
 * ============================================================
 * 设计取向是「先发后审」：
 *   发帖立刻成功，审查在后台跑，跑完再改状态。
 *   不为了一条发言让用户盯着转圈等两三秒。
 *
 * 三个兜底，防止审查把正常内容也堵住：
 *   1. 没配 API key      → 直接放行（等于关了这个功能）
 *   2. 接口超时/报错     → 放行，记下 reviewError，留给人工看
 *   3. pending 超过 10 分钟 → feed 那边当作已通过（进程重启也不会永久藏帖）
 *
 * 环境变量：
 *   SAMLAMP_DEEPSEEK_KEY   DeepSeek 的 API key（sk- 开头）
 *   SAMLAMP_DEEPSEEK_BASE  可选，默认 https://api.deepseek.com
 *   SAMLAMP_DEEPSEEK_MODEL 可选，默认 deepseek-chat
 * ============================================================
 */

const TIMEOUT_MS = 15000;

const SYSTEM_PROMPT = [
  "你是社区内容审核员。判断用户这段发言是否违规。",
  "",
  "只要沾上下面任何一条，就判 BLOCK：",
  "1. 色情、性暗示、成人内容",
  "2. 暴力、血腥、自残、教唆伤害",
  "3. 辱骂、人身攻击、地域或性别歧视",
  "4. 广告、拉群、引流到其他平台",
  "5. 违法信息：毒品、赌博、诈骗、买卖账号",
  "6. 泄露他人隐私：真实姓名、电话、住址、证件号",
  "7. 政治敏感",
  "",
  "正常讨论、吐槽、玩梗、二次元内容、对作品的意见，都不算违规。",
  "拿不准的时候判 PASS —— 后面还有人工复核，误杀比漏放更让人难受。",
  "",
  "输出格式，严格遵守：",
  "第一行只写 PASS 或 BLOCK，不要有任何其他字符",
  "如果是 BLOCK，第二行用不超过 20 个字写原因",
].join("\n");

export function reviewConfigured() {
  return !!process.env.SAMLAMP_DEEPSEEK_KEY;
}

export function reviewStatus() {
  return {
    configured: reviewConfigured(),
    base: process.env.SAMLAMP_DEEPSEEK_BASE || "https://api.deepseek.com",
    model: process.env.SAMLAMP_DEEPSEEK_MODEL || "deepseek-chat",
    hasKey: !!process.env.SAMLAMP_DEEPSEEK_KEY,
  };
}

/**
 * @returns {Promise<{ok:boolean, verdict:"PASS"|"BLOCK"|"SKIP", reason:string, error?:string}>}
 *   ok=false 表示审查本身没跑成（网络、额度、解析），调用方应当放行
 */
export async function reviewText(text) {
  const content = String(text || "").trim();
  if (!content) return { ok: true, verdict: "PASS", reason: "" };

  const key = process.env.SAMLAMP_DEEPSEEK_KEY;
  if (!key) return { ok: true, verdict: "SKIP", reason: "没配 API key" };

  const base = (process.env.SAMLAMP_DEEPSEEK_BASE || "https://api.deepseek.com").replace(/\/+$/, "");
  const model = process.env.SAMLAMP_DEEPSEEK_MODEL || "deepseek-chat";

  let res;
  try {
    res = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + key,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 60,
        stream: false,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: content },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    return { ok: false, verdict: "PASS", reason: "", error: "请求失败：" + (e && e.message ? e.message : e) };
  }

  if (!res.ok) {
    let body = "";
    try { body = (await res.text()).slice(0, 200); } catch { /* 忽略 */ }
    return { ok: false, verdict: "PASS", reason: "", error: "HTTP " + res.status + " " + body };
  }

  let data;
  try {
    data = await res.json();
  } catch (e) {
    return { ok: false, verdict: "PASS", reason: "", error: "返回不是 JSON" };
  }

  const raw = String(
    (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || ""
  ).trim();

  if (!raw) return { ok: false, verdict: "PASS", reason: "", error: "模型返回是空的" };

  /* 第一行判结论，第二行是理由；模型偶尔会在前面加「结论：」之类，一起兼容掉 */
  const lines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const head = (lines[0] || "").replace(/[^A-Za-z]/g, "").toUpperCase();

  let verdict = "PASS";
  if (head.indexOf("BLOCK") === 0 || head.indexOf("REJECT") === 0 || head.indexOf("FAIL") === 0) {
    verdict = "BLOCK";
  } else if (head.indexOf("PASS") === 0 || head.indexOf("OK") === 0 || head.indexOf("ALLOW") === 0) {
    verdict = "PASS";
  } else {
    /* 看不懂就放行，让人工兜底 */
    return { ok: false, verdict: "PASS", reason: "", error: "看不懂的返回：" + raw.slice(0, 60) };
  }

  const reason = verdict === "BLOCK" ? (lines[1] || "").slice(0, 40) : "";
  return { ok: true, verdict, reason };
}
