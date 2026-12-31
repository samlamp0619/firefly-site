import { adminToken, validAdminToken } from "../admin-token.js";
// 管理员专用，仅通过 Authorization 请求头验证身份。
import { getStore } from "@edgeone/pages-blob";

const STORE_NAME = "exam";

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function onRequestGet(context) {
  const token = adminToken(context.request);
  if (!token) return json({ ok: false, error: "缺少令牌" }, 401);
  if (!validAdminToken(token)) return json({ ok: false, error: "令牌不正确" }, 403);

  try {
    const store = getStore(STORE_NAME);
    const { blobs } = await store.list({ prefix: "records/", consistency: "strong" });

    /* 并行读，原因同 submissions.js */
    const loaded = await Promise.all(blobs.map(async b => {
      try {
        const rec = await store.get(b.key, { type: "json", consistency: "strong" });
        return rec && rec.id ? rec : null;
      } catch { return null; }
    }));

    const items = loaded.filter(Boolean).map(rec => ({
      id: rec.id,
      qq: rec.qq,
      nickname: rec.nickname || "",
      score: rec.score,
      total: rec.total,
      percent: rec.percent,
      startedAt: rec.startedAt,
      submittedAt: rec.submittedAt,
      durationSec: rec.durationSec,
      // ⚠️ 这个字段必须带上：导出脚本靠它区分「预览自测」和「正式答卷」
      preview: rec.preview === true,
      feedback: rec.feedback || "",
    }));
    // 分数高的在前；同分先交的在前
    items.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.submittedAt < b.submittedAt ? -1 : a.submittedAt > b.submittedAt ? 1 : 0;
    });

    return json({ ok: true, count: items.length, items });
  } catch (e) {
    console.error("[exam-results] 读取失败", e && e.message, e && e.stack);
    return json({ ok: false, error: "读取失败：" + (e && e.message ? e.message : "未知错误") }, 500);
  }
}

export async function onRequestDelete(context) {
  const url = new URL(context.request.url);
  const token = adminToken(context.request);
  const id = (url.searchParams.get("id") || "").trim();

  if (!token) return json({ ok: false, error: "缺少令牌" }, 401);
  if (!validAdminToken(token)) return json({ ok: false, error: "令牌不正确" }, 403);
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) return json({ ok: false, error: "id 格式不对" }, 400);

  try {
    const store = getStore(STORE_NAME);
    await store.delete(`records/${id}.json`);
    return json({ ok: true, deleted: id });
  } catch (e) {
    console.error("[exam-results] 删除失败", e && e.message);
    return json({ ok: false, error: "删除失败：" + (e && e.message ? e.message : "未知错误") }, 500);
  }
}
