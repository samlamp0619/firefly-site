// 页面仅发送 Authorization。保留已有脚本使用的查询参数以及部分接口的 x-token。
export function adminToken(request, allowXToken = false) {
  const header = request.headers.get("Authorization");
  if (header) return /^Bearer (\S{1,512})$/i.exec(header)?.[1] || "";
  return new URL(request.url).searchParams.get("token")
    || (allowXToken && request.headers.get("x-token")) || "";
}
