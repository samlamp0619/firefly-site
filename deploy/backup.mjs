/**
 * 备份 SQLite → /srv/samlamp/backup/blob-YYYYMMDD-HHMMSS.db
 * ============================================================
 * 用 VACUUM INTO，它是 SQLite 原生的在线备份：
 *   · 不用停服务
 *   · 保证一致（不会拷到写了一半的页）
 *   · 顺带整理碎片，文件比原库还小
 *
 * 别用直接 cp —— WAL 模式下只拷 blob.db 会丢掉还没落盘的事务。
 * ============================================================
 */
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";

const DB = process.env.SAMLAMP_DB || "/srv/samlamp/data/blob.db";
const DIR = process.env.SAMLAMP_BACKUP_DIR || "/srv/samlamp/backup";

const p = n => String(n).padStart(2, "0");
const d = new Date();
const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;

mkdirSync(DIR, { recursive: true });
const out = `${DIR}/blob-${stamp}.db`;

const db = new DatabaseSync(DB);
db.exec(`VACUUM INTO '${out}'`);
db.close();

console.log(out);
