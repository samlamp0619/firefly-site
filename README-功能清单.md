# 站点功能清单

> 最后更新：2026-12-04
> 线上：https://samlamp.top（阿里云 ECS + Caddy + SQLite）

---

## 一、前台页面

| 页面 | 地址 | 作用 |
|---|---|---|
| 首页 | `/` | 单页长滚动，11 个区块 |
| 社区 | `/community.html` | 发帖 / 评论 / 点赞 |
| 在线对话 | `/chat.html` | 和 AstrBot 聊天 |
| 设置 | `/settings.html` | 账号 / 外观 / 背景 |
| 404 | `/404.html` | 自定义 404 |
| 管理后台 | `/p-dsfdt3i28u.html` | 隐藏地址，需管理员令牌 |
| 考核 | `/exam.html` | 已下架，无入口（保留备用）|

### 首页区块

```
#hero        首屏：标题 / 三个 CTA
#about       关于我
#notice      公告（2 张卡）
#schedule    发稿计划（月历，可翻月）
#resources   资源（背景图下载）
#projects    我的作品（B站投稿，自动同步 + 搜索 + 分页）
#materials   视频素材（自制素材，封面卡片 + 外链）
#follow      关注 CTA
#community   社区预览（最热 3 条）
#contact     联系我
#survey      歌曲投稿表单
```

### 顶部导航（4 项分组）

```
首页
作品 ▾   发稿计划 / 翻唱作品 / 视频素材
互动 ▾   社区 / 在线对话 / 歌曲投稿
更多 ▾   关于我 / 公告 / 资源 / 联系我
```

---

## 二、账号系统

### 注册

- 用户名 + QQ 号 + 密码
- **按注册先后发五位数 SID**（00001 起）
- 用户名唯一、QQ 唯一（一个 QQ 只能注册一次）
- 密码 PBKDF2 10 万次迭代

### 登录

- **只需用户名 + 密码**（QQ 不能当账号用）
- 连错 5 次锁 10 分钟
- 会话 = HMAC 签名 Cookie，30 天有效，HttpOnly

### 账号信息

- 左下角徽标显示 `SID 00001`
- 设置页显示用户名 / SID / QQ，可退出

### 黄V 认证

- 站主手动授予
- 帖子和评论的用户名旁边显示金色 V
- 聊天额度从 15 条提到 300 条

---

## 三、社区

| 功能 | 说明 |
|---|---|
| 发帖 | 2~1000 字纯文字，60 秒冷却 |
| 评论 | 每条帖子下，可删自己的 |
| 点赞 | 每人每帖一票，可取消 |
| 排序 | 最新 / 最热 |
| 分页 | 游标翻页，每页 12 条 |
| 查作者 | 点用户名展开 SID 和 QQ（**需登录**）|
| 删除 | 自己的帖子 / 评论，或管理员 |

帖子展示：用户名 + 黄V + 相对时间 + 正文 + 赞数 + 评论数。

---

## 四、在线对话

- 登录后才能用
- 额度：普通 15 条/天，黄V 300 条/天（北京时间 0 点重置）
- 链路：浏览器发消息 → 网站队列 → 家里电脑的桥接脚本 → AstrBot → 写回 → 浏览器轮询
- 延迟约 5~8 秒
- 对话历史存 localStorage

---

## 五、设置页

| 区块 | 内容 |
|---|---|
| 账号 | 登录 / 注册 / 资料 / 退出 |
| 外观 | 深色·浅色分段 + 跟随系统 |
| 背景 | 预览 + 播放器（上一张/暂停/下一张）+ 图片·纯色模式 + 调色盘 + 自动轮换 + 只看实时图 + 换一批 |
| 关于 | 各页面入口 + 说明 |

### 背景相关的 localStorage

| key | 作用 |
|---|---|
| `bg-rotate` | `"0"` = 停止轮换 |
| `bg-index` | 当前第几张 |
| `bg-mode` | `"image"` / `"solid"` |
| `bg-color` | 纯色值 |
| `bg-rt-only` | 只看实时图 |
| `bg-live-pool` | 「换一批」拉到的图 |
| `theme` | `"dark"` / `"light"`，没有 = 跟随系统 |

---

## 六、发稿计划

- 月历视图，左右切月份
- 日期底色自动区分：已过（灰）/ 今天（黄）/ 待发（绿）
- 已发布的带 B 站直链
- 串烧类用 `medley` 列出曲目
- 当前覆盖 2025-12 ~ 2026-12，共 13 个月

**加一条**：改 `schedule.js` 的 `SCHEDULE` 数组。

---

## 七、作品区（B 站同步）

- 自动同步 B 站投稿列表（`videos.js`）
- 最新投稿卡片
- 全部投稿列表 + 搜索 + 分页
- 每次构建自动跑 `refresh-videos.mjs`

---

## 八、视频素材

- 封面卡片（16:9）+ 标题 + 规格 + 标签
- 点开跳外链（视频不托管在本站）
- 数据在 `materials.js` 的 `MATERIALS` 数组

---

## 九、访客统计

- 右上角「你是本站第 N 位访客 · 总访问量 M 次」
- 主源 `count.js`（自建，需绑定 KV，当前未绑）
- 兜底 Vercount

---

## 十、管理后台

地址：`/p-dsfdt3i28u.html`（随机串，`admin.html` 返回 404）
鉴权：管理员令牌，存 localStorage

| 区块 | 功能 |
|---|---|
| 概览 | 账号 / 黄V / 帖子 / 评论 / 点赞 / 今日对话 + 7 天柱状图 |
| 投稿点歌 | 列表 + 搜索 + 删除 + 导出 CSV |
| 账号 | 列表 + 搜索 + 给/取消黄V + 重置密码 + 删除 |
| 社区 | 帖子列表 + 展开评论 + 删除 |
| 考核记录 | 列表 + 搜索 + 删除 + 导出 CSV |
| 诊断 | 会话密钥状态 / 号段游标 / 重算号段 |

另有 `?raw=1` / `?raw=2` / `?debug=1` 三个诊断开关（需令牌）。

---

## 十一、后端接口（19 个）

### 账号

```
POST /api/auth-register   注册
POST /api/auth-login      登录
POST /api/auth-logout     退出
GET  /api/auth-me         查会话
GET  /api/auth-admin      账号列表（令牌）
POST /api/auth-admin      重置密码 / 删号 / 重算号段 / 黄V（令牌）
```

### 社区

```
GET    /api/community-posts      信息流
POST   /api/community-posts      发帖
DELETE /api/community-posts      删帖
GET    /api/community-comments   评论列表
POST   /api/community-comments   发评论
DELETE /api/community-comments   删评论
POST   /api/community-like       点赞切换
GET    /api/community-user       查作者 SID/QQ（需登录）
```

### 聊天

```
POST /api/chat-send              发消息
GET  /api/chat-fetch             取回复
GET  /api/chat-bridge            桥接取队列（令牌）
POST /api/chat-bridge            桥接写回复（令牌）
```

### 投稿 / 考核

```
POST   /api/submit          提交歌曲投稿
GET    /api/submissions     投稿列表（令牌）
DELETE /api/submissions     删投稿（令牌）
GET    /api/exam-start      开考
POST   /api/exam-submit     交卷
GET    /api/exam-results    成绩列表（令牌）
DELETE /api/exam-results    删成绩（令牌）
```

### 其他

```
GET /api/count           访客计数
GET /api/admin-stats     后台概览（令牌）
```

---

## 十二、技术架构

```
静态页面 + 前端脚本      Caddy 直接发 /srv/samlamp/app 里的文件
接口                    19 个，Node 跑在 127.0.0.1:3000
存储                    SQLite（/srv/samlamp/data/blob.db）
                        用户 / 社区 / 聊天 / 投稿 / 考试 / 计数
HTTPS                   Caddy 自动向 Let's Encrypt 申请并续期
聊天 bot                 家里电脑的 AstrBot + 轮询桥接脚本
服务器                   阿里云 ECS 8.153.177.97（2核2G/3M/40G，Ubuntu 26.04）
```

一台机器跑三个东西：Caddy（80/443，静态 + 反代）、Node 后端（127.0.0.1:3000）、
SQLite（文件，没有独立进程）。都是 systemd 托管，开机自启、崩了自动拉。

`edge-functions/api/` 里那 19 个文件一个字没改——`server/resolve-hook.mjs`
把 `import { getStore } from "@edgeone/pages-blob"` 重定向到 `server/store.js`
（SQLite 版），所以同一份业务代码既能跑在 EdgeOne 上，也能跑在自己服务器上。

部署和运维细节见 [`deploy/README.md`](deploy/README.md)。

**改动上线**：推到 GitHub → 服务器上跑 `bash /srv/samlamp/app/deploy/deploy.sh`。

---

## 十三、从 EdgeOne 迁移（2026-12-04）

原来在 EdgeOne Pages（境外节点，走 CDN），ICP 备案下来后搬到阿里云 ECS。
数据是一条条从 Blob 导出来灌进 SQLite 的：

```
users 22 条 / community 13 条 / chat 40 条 / submissions 3 条 / exam 31 条
```

3 个账号原样保留：SID 00001 `samlamp`（黄 V）、00002 `流萤_辅助测试`、00003 `那维莱特`。
SID 计数器也接回 3，下一个注册的是 00004。

访客计数的起点接到了 Vercount 的读数（288 UV / 576 PV），所以首页数字是连续的，
没有从 0 重新数。

---

## 十四、本地工具（tools/）

| 脚本 | 作用 |
|---|---|
| `管理账号.bat` + `manage-accounts.ps1` | 命令行管账号（网页版是后台页）|
| `启动聊天桥.bat` + `chat-bridge.ps1` | 聊天桥，跑在 AstrBot 那台电脑 |
| `拉取投稿.bat` + `pull-submissions.ps1` | 导出投稿 → xlsx |
| `拉取考核成绩.bat` + `pull-exam-results.ps1` | 导出考核 → xlsx |
| `同步投稿.bat` + `sync-and-push.ps1` | 同步 B站数据并推送 |
| `deploy-github.bat` | 一键部署 |
| `refresh_bg.py` | 拉实时背景图 → `bg-realtime.js` |
| `refresh_videos.py` | 同步 B站投稿 → `videos.js` |
| `build_font.py` | 生成标题字体子集 |
| `optimize_bg.ps1` | 压缩背景图 |
| `submissions-token.txt` | 管理令牌（不进仓库）|

---

## 十五、设计

- 青绿色主题（`--purple` / `--pink`），深色为默认
- 樱花 + 萤火虫粒子背景
- 背景图轮播（Ken Burns 缩放）
- 响应式：桌面 / 平板 / 手机
- 中文排版规范（中英文空格、全角标点）
- 文案按 UX 规范写过一遍（去掉系统词和 AI 味）

---

## 十六、待办 / 已知问题

| 项 | 状态 |
|---|---|
| 公安备案 | 已提交，审核中；社区和 AI 对话等通过后再开 |
| 视频素材下载链接 | 还空着，等上传网盘或 B站 |
| 投稿 / 考核列表 | 并行读后仍需 2~8 秒，记录上百时要改成汇总文件 |
| `exam.html` | 已下架，保留备用 |
| 后台令牌写死在代码里 | 目前 4 个文件各存一份 sha256，想改成环境变量 |
| 单机无冗余 | ECS 只有一台，靠每日 SQLite 备份兜底，没做异地容灾 |
