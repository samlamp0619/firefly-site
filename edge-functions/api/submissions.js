import { adminToken, validAdminToken } from "../admin-token.js";
// 管理员专用，仅通过 Authorization 请求头验证身份。
import { getStore } from "@edgeone/pages-blob";

const STORE_NAME = "submissions";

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
    // 强一致：刚提交的投稿也要立刻能读到
    const { blobs } = await store.list({ prefix: "items/", consistency: "strong" });

    /* 并行读。原来是 for 循环串行，每条约 2 秒的 Blob 往返叠起来，
       几条记录就把函数超时耗光了。 */
    const loaded = await Promise.all(blobs.map(async b => {
      try {
        const rec = await store.get(b.key, { type: "json", consistency: "strong" });
        return rec && rec.id ? rec : null;
      } catch { return null; }
    }));
    const items = loaded.filter(Boolean);
    items.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

    return json({ ok: true, count: items.length, items });
  } catch (e) {
    console.error("[submissions] 读取失败", e && e.message, e && e.stack);
    return json({ ok: false, error: "读取失败：" + (e && e.message ? e.message : "未知错误") }, 500);
  }
}

/* 删除一条投稿：DELETE /api/submissions?id=…
   控制台的 Blob 只有只读浏览，删不掉东西，所以这里补一个。 */
export async function onRequestDelete(context) {
  const url = new URL(context.request.url);
  const token = adminToken(context.request);
  const id = (url.searchParams.get("id") || "").trim();

  if (!token) return json({ ok: false, error: "缺少令牌" }, 401);
  if (!validAdminToken(token)) return json({ ok: false, error: "令牌不正确" }, 403);
  if (!id) return json({ ok: false, error: "缺少 id" }, 400);
  // id 只允许字母数字和短横线，避免拼出 ../ 之类的奇怪 key
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) return json({ ok: false, error: "id 格式不对" }, 400);

  try {
    const store = getStore(STORE_NAME);
    await store.delete(`items/${id}.json`);
    return json({ ok: true, deleted: id });
  } catch (e) {
    console.error("[submissions] 删除失败", e && e.message, e && e.stack);
    return json({ ok: false, error: "删除失败：" + (e && e.message ? e.message : "未知错误") }, 500);
  }
}
