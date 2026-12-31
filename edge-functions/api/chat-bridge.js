// 网站已直连模型。未经过 Caddy 的请求也不得再读写旧队列或历史回复。
export function onRequest() {
  return Response.json({ ok: false, error: "聊天桥已停用" }, {
    status: 410,
    headers: { "Cache-Control": "no-store" },
  });
}
