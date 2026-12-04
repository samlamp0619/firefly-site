# 服务器部署

站点现在跑在自己的阿里云 ECS 上，不再依赖 EdgeOne Pages。

## 机器

| 项 | 值 |
|---|---|
| 公网 IP | `8.153.177.97` |
| 系统 | Ubuntu 26.04.1 LTS |
| 规格 | 2 核 2G / 3M 带宽 / 40G ESSD |
| 域名 | `samlamp.top`、`www.samlamp.top`（A 记录已指过来） |
| 备案 | 沪ICP备2026065773号-1 |

## 目录

```
/srv/samlamp/
├── app/          仓库 + 构建产物（git 管理，可随时重置）
│   ├── *.html
│   ├── *.js  *.css            源码
│   ├── main.<hash>.js  ...    构建产物（build.mjs 生成，git 忽略）
│   ├── edge-functions/api/    19 个接口，EdgeOne 和自建服务器共用
│   ├── server/                Node 适配层 + SQLite 存储
│   └── deploy/                就是本目录
├── data/
│   └── blob.db               全部数据（SQLite），备份就备这一个文件
└── logs/
```

## 三个进程

| 服务 | 端口 | 作用 |
|---|---|---|
| `samlamp.service` | 127.0.0.1:3000 | Node 后端，把 `edge-functions/api/` 跑在 Node 上 |
| `caddy.service` | 80 / 443 | 静态文件 + 反代 `/api/*` + 自动 HTTPS |
| — | — | 数据在 SQLite，没有独立数据库进程 |

## 日常更新

改了代码推到 GitHub 之后，在服务器上跑：

```bash
bash /srv/samlamp/app/deploy/deploy.sh
```

这个脚本会：拉最新代码 → 清掉旧构建产物 → `node build.mjs` → 重启后端 → 重载 Caddy → 自检。

**不会碰 `/srv/samlamp/data/blob.db`。**

## 为什么不用 `git pull`

`build.mjs` 会直接改写 HTML 里的资源引用并生成带哈希的副本，也就是**工作区永远是脏的**。
所以用 `git reset --hard origin/main` 强制对齐远端，再用 `git clean -fdx` 清掉上一轮的哈希文件。

## 备份

```bash
# 手动备一份
sqlite3 /srv/samlamp/data/blob.db ".backup /srv/samlamp/backup/blob-$(date +%F).db"

# 或者直接拷（先停服务更稳）
systemctl stop samlamp
cp /srv/samlamp/data/blob.db /srv/samlamp/backup/blob-$(date +%F).db
systemctl start samlamp
```

自动备份在 `/etc/cron.d/samlamp-backup`，每天凌晨 4 点存一份，保留 14 天。

## 数据是怎么从 EdgeOne 搬过来的

EdgeOne Pages 用的是 Blob 存储，没有导出功能。搬家时临时加了一个 `/api/backup` 接口
把 5 个 store 的原文全吐成 JSON，拉下来后灌进 SQLite：

```
users 22 条 / community 13 条 / chat 40 条 / submissions 3 条 / exam 31 条
```

导完就把那个接口删了。SQLite 的表结构和 Blob 的键值一一对应：

```sql
CREATE TABLE blobs (
  store   TEXT NOT NULL,   -- users / community / chat / submissions / exam
  key     TEXT NOT NULL,   -- 就是原来 Blob 里的路径，如 users/users/<regId>.json
  value   TEXT,
  updated INTEGER NOT NULL,
  PRIMARY KEY (store, key)
);
```

## 接口为什么一行没改

`edge-functions/api/*.js` 里都写着 `import { getStore } from "@edgeone/pages-blob"`。
`server/resolve-hook.mjs` 注册了一个模块解析钩子，把这行重定向到 `server/store.js`
（复刻了 `getStore()` 的 `get / set / setJSON / delete / list` 五个方法）。

好处是 EdgeOne 和自建服务器共用同一份业务代码，以后想搬去哪都行。

## 证书

Caddy 自动向 Let's Encrypt 申请，到期前 30 天自动续。
证书在 `/var/lib/caddy/.local/share/caddy/certificates/`。

手动触发重签：

```bash
systemctl restart caddy
journalctl -u caddy -f
```

## 排查

```bash
systemctl status samlamp caddy        # 服务活着吗
journalctl -u samlamp -n 100          # 后端日志
journalctl -u caddy -n 100            # Caddy 日志
tail -f /var/log/caddy/samlamp.log    # 访问日志
curl -s http://127.0.0.1:3000/api/health   # 后端直连
ss -tlnp | grep -E ':80|:443|:3000'   # 端口
```

常见故障：

- **页面 404 但服务在跑** → Caddyfile 的 `root` 指错了，或 `build.mjs` 没跑成功
- **接口 500** → `journalctl -u samlamp`，多半是某个 `edge-functions/api/*.js` 抛异常
- **登录后立刻掉线** → 检查是不是用 `http://` 访问的，Cookie 带 `Secure` 在明文下存不住
- **证书签不下来** → 域名没解析到本机，或阿里云安全组没放行 443
