// 管理员指定的兼容接口：只连接有公网 IPv4 的 HTTPS 域名。
// 保留原始域名做 SNI 和证书校验，TCP 连接直接使用本次检查过的地址。
import dns from "node:dns";
import https from "node:https";
import { BlockList, isIP } from "node:net";

const reserved = new BlockList();
for (const [addr, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3],
]) reserved.addSubnet(addr, bits);
reserved.addAddress("168.63.129.16");

export function customBase(value) {
  if (typeof value !== "string" || value.length > 512 || !/^https:\/\//i.test(value.trim()) ||
      /[\\?#@\s]/.test(value.trim())) return null;
  let u;
  try { u = new URL(value.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port === "0" || isIP(u.hostname) ||
      !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z][a-z0-9-]+$/.test(u.hostname) ||
      /\.(localhost|local|internal|lan)$/.test(u.hostname)) return null;
  // 也允许从服务商控制台复制完整的对话或模型列表地址。
  return u.href.replace(/\/+$/, "").replace(/\/(?:chat\/completions|models)$/i, "").replace(/\/+$/, "");
}

function publicLookup(host, options, done) {
  dns.lookup(host, { family:4, all:true }, (err, addresses) => {
    if (err) return done(err);
    if (!addresses.length || addresses.some(({address}) => isIP(address) !== 4 || reserved.check(address))) {
      return done(new Error("AI endpoint unavailable"));
    }
    if (options.all) return done(null, addresses);
    done(null, addresses[0].address, 4);
  });
}

// 不跟随重定向、不共享连接池；限制第三方响应体，防止影响同进程的站点服务。
export function customRequest(url, {method, headers, body, signal}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method, headers, signal, family:4, agent:false, lookup:publicLookup, rejectUnauthorized:true,
    }, res => {
      res.on("error", reject);
      if (res.statusCode !== 200) {
        const status = res.statusCode >= 300 && res.statusCode <= 599 ? res.statusCode : 502;
        resolve(new Response(null, {status}));
        res.destroy();
        return;
      }
      let size = 0;
      const chunks = [];
      res.on("data", chunk => {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) {
          reject(new Error("AI response too large"));
          res.destroy();
        } else chunks.push(chunk);
      });
      res.on("end", () => resolve(new Response(Buffer.concat(chunks))));
    });
    req.on("error", reject);
    req.end(body);
  });
}
