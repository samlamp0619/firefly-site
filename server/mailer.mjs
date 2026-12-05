/**
 * 极简 SMTP 客户端 —— 只为发验证码，不引第三方包
 * ============================================================
 * 为什么自己写：
 *   server/ 这套后端是零依赖的（node:http + node:sqlite + node:fs），
 *   为了一封验证码邮件装 nodemailer 不太值当。SMTP 发信本身也就那几步。
 *
 * 支持范围：
 *   · 只有 SSL 直连（465），不支持 587 + STARTTLS
 *     —— QQ 邮箱、163、Gmail 都支持 465，个人站够用了
 *   · 只发纯文本 / 简单 HTML，不带附件
 *
 * 需要的环境变量（写进 systemd unit）：
 *   SAMLAMP_SMTP_HOST   smtp.qq.com
 *   SAMLAMP_SMTP_PORT   465
 *   SAMLAMP_SMTP_USER   你的账号，如 123456@samlamp.top
 *   SAMLAMP_SMTP_PASS   授权码（不是登录密码）
 *   SAMLAMP_SMTP_FROM   发件人显示名，可省略，默认用 USER
 * ============================================================
 */
import tls from "node:tls";
import { randomBytes } from "node:crypto";

const CONNECT_TIMEOUT = 15000;
const CMD_TIMEOUT = 20000;

export function smtpConfigured() {
  const e = process.env;
  return !!(e.SAMLAMP_SMTP_HOST && e.SAMLAMP_SMTP_USER && e.SAMLAMP_SMTP_PASS);
}

export function smtpStatus() {
  const e = process.env;
  return {
    configured: smtpConfigured(),
    host: e.SAMLAMP_SMTP_HOST || "",
    port: Number(e.SAMLAMP_SMTP_PORT) || 465,
    user: e.SAMLAMP_SMTP_USER || "",
    hasPass: !!e.SAMLAMP_SMTP_PASS,
  };
}

/* ---------- 一个能按行收响应的套接字包装 ---------- */

class Smtp {
  constructor(socket) {
    this.sock = socket;
    this.buf = "";
    this.waiters = [];
    this.dead = false;

    socket.setEncoding("utf8");
    socket.on("data", d => {
      this.buf += d;
      this.pump();
    });
    socket.on("error", err => this.fail(err));
    socket.on("close", () => this.fail(new Error("SMTP 连接被关闭")));
  }

  fail(err) {
    if (this.dead) return;
    this.dead = true;
    while (this.waiters.length) this.waiters.shift().reject(err);
  }

  /* 扫描缓冲区里的完整响应：SMTP 多行用 "250-xxx"，最后一行是 "250 xxx" */
  pump() {
    for (;;) {
      if (!this.waiters.length) return;

      const lines = this.buf.split("\r\n");
      let consumed = 0;
      let found = null;
      for (const line of lines) {
        if (line === "" && consumed + 2 > this.buf.length) break;
        consumed += line.length + 2;
        if (/^\d{3} /.test(line)) {
          found = { code: Number(line.slice(0, 3)), text: this.buf.slice(0, consumed) };
          break;
        }
      }
      if (!found) return;

      this.buf = this.buf.slice(consumed);
      const w = this.waiters.shift();
      w.resolve(found);
    }
  }

  send(line) {
    if (this.dead) throw new Error("SMTP 连接已断开");
    this.sock.write(line + "\r\n");
  }

  async cmd(line, expect) {
    if (line != null) this.send(line);
    const r = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("SMTP 响应超时：" + (line || ""))), CMD_TIMEOUT);
      this.waiters.push({
        resolve: v => { clearTimeout(timer); resolve(v); },
        reject: e => { clearTimeout(timer); reject(e); },
      });
    });
    if (expect && !expect.includes(r.code)) {
      throw new Error(`SMTP ${r.code}：${r.text.trim().slice(0, 200)}`);
    }
    return r;
  }

  close() {
    try { this.sock.end(); } catch { /* 已经断了 */ }
  }
}

/* ---------- 邮件头编码 ---------- */

function b64(s) {
  return Buffer.from(String(s), "utf8").toString("base64");
}

/* 中文主题和发件人名要走 RFC 2047 编码，否则收件端看到的是乱码 */
function encodeHeader(s) {
  const str = String(s);
  if (/^[\x20-\x7e]*$/.test(str)) return str;
  return "=?UTF-8?B?" + b64(str) + "?=";
}

function chunk76(b64str) {
  return b64str.replace(/(.{76})/g, "$1\r\n");
}

function buildMessage({ from, fromName, to, subject, text }) {
  const body = chunk76(b64(text));
  return [
    "From: " + (fromName ? encodeHeader(fromName) + " " : "") + "<" + from + ">",
    "To: <" + to + ">",
    "Subject: " + encodeHeader(subject),
    "Date: " + new Date().toUTCString(),
    "Message-ID: <" + randomBytes(12).toString("hex") + "@" + from.split("@").pop() + ">",
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
}

/* ---------- 对外入口 ---------- */

export async function sendMail({ to, subject, text }) {
  if (!smtpConfigured()) {
    throw new Error("SMTP 没配置，注册验证码发不出去");
  }

  const e = process.env;
  const host = e.SAMLAMP_SMTP_HOST;
  const port = Number(e.SAMLAMP_SMTP_PORT) || 465;
  const user = e.SAMLAMP_SMTP_USER;
  const pass = e.SAMLAMP_SMTP_PASS;
  const from = e.SAMLAMP_SMTP_FROM || user;
  const fromName = e.SAMLAMP_SMTP_NAME || "萨姆萤光灯";

  const socket = await new Promise((resolve, reject) => {
    const s = tls.connect({ host, port, servername: host, rejectUnauthorized: true }, () => resolve(s));
    s.setTimeout(CONNECT_TIMEOUT, () => {
      s.destroy();
      reject(new Error(`连不上 SMTP 服务器 ${host}:${port}`));
    });
    s.once("error", err => reject(new Error(`SMTP 连接失败：${err.message}`)));
  });

  const smtp = new Smtp(socket);
  try {
    await smtp.cmd(null, [220]);                       // 服务端的问候
    await smtp.cmd("EHLO samlamp.top", [250]);
    await smtp.cmd("AUTH LOGIN", [334]);
    await smtp.cmd(b64(user), [334]);
    await smtp.cmd(b64(pass), [235]);
    await smtp.cmd(`MAIL FROM:<${from}>`, [250]);
    await smtp.cmd(`RCPT TO:<${to}>`, [250, 251]);
    await smtp.cmd("DATA", [354]);

    /* 正文只能用 send 发，**不能 await 响应**：
       DATA 之后服务器要等单独一行的 "." 才会回 250，
       把正文当成一条「发完就等回话」的命令会一直卡住，直到服务器断开。 */
    const msg = buildMessage({ from, fromName, to, subject, text });
    smtp.send(msg);
    await smtp.cmd(".", [250]);                         // 结束符，这个才有回话
    await smtp.cmd("QUIT", [221]).catch(() => {});
  } finally {
    smtp.close();
  }
}
