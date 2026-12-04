/**
 * SQLite 版 Blob 存储：复刻 @edgeone/pages-blob 的 getStore() 接口
 * ============================================================
 * 原来跑在 EdgeOne 上的接口都这么用：
 *
 *   const store = getStore("users");
 *   await store.get("users/<regId>.json", { type: "json", consistency: "strong" });
 *   await store.setJSON("users/<regId>.json", { ... });
 *   await store.delete("users/<regId>.json");
 *   const r = await store.list({ prefix: "users/", consistency: "strong" });
 *   r.blobs.map(b => b.key)
 *
 * 这里逐一对上，业务代码不用改一个字。
 *
 * 底层就是一张表：
 *   blobs(store, key, value, updated)
 *   PRIMARY KEY (store, key)
 *
 * 好处是终于有真事务和索引了 —— 原来「发号只能靠占位+等待+投票」那套
 * 现在可以换成一条 INSERT ... ON CONFLICT，天然不重号。
 * ============================================================
 */
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";

const DB_PATH = process.env.SAMLAMP_DB || "/srv/samlamp/data/blob.db";

/* 确保目录存在，首次启动时直接用 */
if (!existsSync(dirname(DB_PATH))) mkdirSync(dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS blobs (
    store   TEXT NOT NULL,
    key     TEXT NOT NULL,
    value   TEXT,
    updated INTEGER NOT NULL,
    PRIMARY KEY (store, key)
  );

  CREATE INDEX IF NOT EXISTS idx_blobs_store_key ON blobs (store, key);
`);

/* ---------- 预编译语句：SQLite 每次 prepare 有开销，复用 ---------- */

const SQL = {
  get: db.prepare("SELECT value FROM blobs WHERE store = ? AND key = ?"),
  put: db.prepare(`
    INSERT INTO blobs (store, key, value, updated) VALUES (?, ?, ?, ?)
    ON CONFLICT (store, key) DO UPDATE SET value = excluded.value, updated = excluded.updated
  `),
  del: db.prepare("DELETE FROM blobs WHERE store = ? AND key = ?"),
  list: db.prepare("SELECT key FROM blobs WHERE store = ? AND key LIKE ? ORDER BY key"),
  listAll: db.prepare("SELECT key FROM blobs WHERE store = ? ORDER BY key"),
  count: db.prepare("SELECT COUNT(*) AS n FROM blobs WHERE store = ? AND key LIKE ?"),
  /* 原子自增：读+改+写合成一条 SQL，并发下也不会丢计数 */
  bump: db.prepare(`
    INSERT INTO blobs (store, key, value, updated) VALUES (?, ?, ?, ?)
    ON CONFLICT (store, key) DO UPDATE SET
      value = CAST(CAST(COALESCE(blobs.value, '0') AS INTEGER) + CAST(excluded.value AS INTEGER) AS TEXT),
      updated = excluded.updated
  `),
};

/* LIKE 里的 % 和 _ 要转义，否则 key 里有下划线会误匹配 */
function likeEscape(s) {
  return s.replace(/[\\%_]/g, m => "\\" + m);
}

/**
 * 拿一个 store 句柄。和 EdgeOne 一样，同名 store 共享同一个命名空间。
 */
export function getStore(name) {
  if (!name || typeof name !== "string") throw new Error("getStore: 缺少 store 名");
  const store = name;

  return {
    /**
     * 读一条。
     * @param {string} key
     * @param {{ type?: "json"|"text", consistency?: string }} [opts]
     * @returns {Promise<any|null>} 不存在返回 null（和 EdgeOne 行为一致）
     */
    async get(key, opts = {}) {
      const row = SQL.get.get(store, String(key));
      if (!row || row.value == null) return null;
      if (opts.type === "json") {
        try { return JSON.parse(row.value); } catch { return null; }
      }
      return row.value;
    },

    /** 写一条文本 */
    async set(key, value, opts = {}) {
      const text = typeof value === "string" ? value : JSON.stringify(value);
      SQL.put.run(store, String(key), text, Date.now());
      return { ok: true, key, etag: "" };
    },

    /** 写一条 JSON —— 接口里主要用这个 */
    async setJSON(key, obj) {
      SQL.put.run(store, String(key), JSON.stringify(obj), Date.now());
      return { ok: true, key };
    },

    /** 删一条。不存在也不报错，和 EdgeOne 一致 */
    async delete(key) {
      SQL.del.run(store, String(key));
      return { ok: true };
    },

    /**
     * 列目录。
     * @param {{ prefix?: string, consistency?: string, limit?: number }} [opts]
     * @returns {Promise<{ blobs: { key: string }[], cursor: string }>}
     */
    async list(opts = {}) {
      const prefix = opts.prefix ? String(opts.prefix) : "";
      const rows = prefix
        ? SQL.list.all(store, likeEscape(prefix) + "%")
        : SQL.listAll.all(store);

      const blobs = rows.map(r => ({ key: r.key, etag: "" }));
      const limited = opts.limit ? blobs.slice(0, opts.limit) : blobs;
      return { blobs: limited, cursor: "" };
    },

    /** 不是 EdgeOne 的 API，是这里加的方便方法：数一下某前缀下有多少条 */
    async count(prefix = "") {
      const row = SQL.count.get(store, likeEscape(prefix) + "%");
      return Number(row && row.n) || 0;
    },

    /**
     * 也不是 EdgeOne 的 API：原子自增，返回加完之后的值。
     * 访客计数用得上——原来那套「读出来 +1 再写回去」在并发下会丢数字。
     * EdgeOne 的 Blob 实现没有这个方法，调用方要自己判一下。
     */
    async bump(key, delta = 1) {
      SQL.bump.run(store, String(key), String(Math.trunc(delta)), Date.now());
      const row = SQL.get.get(store, String(key));
      return Number(row && row.value) || 0;
    },
  };
}

/**
 * 删掉整个 store 的所有数据。只在维护脚本里用，接口不会碰。
 */
export function wipeStore(name) {
  db.exec(`DELETE FROM blobs WHERE store = '${String(name).replace(/'/g, "''")}'`);
}

export { db };
