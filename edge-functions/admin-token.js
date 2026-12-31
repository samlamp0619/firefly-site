// 只接受请求头。摘要由 systemd 单独注入，缺少配置时拒绝所有管理操作。
import { createHash, timingSafeEqual } from "node:crypto";

export function adminToken(request) {
  return /^Bearer (\S{1,512})$/i.exec(request.headers.get("Authorization") || "")?.[1] || "";
}

export function validAdminToken(token) {
  const digest = process.env.SAMLAMP_ADMIN_SHA256;
  if (!/^[a-f0-9]{64}$/.test(digest || "") || typeof token !== "string" || !token || token.length > 512) return false;
  const given = createHash("sha256").update(token).digest();
  return timingSafeEqual(given, Buffer.from(digest, "hex"));
}
