# 星间夜谈 · 夜航酒馆 Beta

这是 Samlamp 网站上的静态网页游戏 Beta。游戏逻辑、随机、存档和音乐状态都在浏览器执行；网站端只需提供静态文件和一次轻量级入场验证。

## 本地预览

在项目根目录执行：

```powershell
node tools/game-server.mjs
```

然后打开（本机预览不要求登录或体验密钥）：

```text
http://127.0.0.1:4173/game.html
```

如果端口被占用，可以执行 `node tools/game-server.mjs --port 4174`。

## 网站发布与访问控制

网站入口：

```text
https://samlamp.top/game.html
```

线上先登录 Samlamp 账号，再输入体验密钥。密钥只由后端从 `SAMLAMP_GAME_ACCESS_KEY` 环境变量读取，不进入前端、Git 或构建产物；连续输错 8 次会按来源 IP 限制 15 分钟。服务器部署时在权限为 `600` 的 `/etc/samlamp/game.env` 中设置该变量，并重启 `samlamp` 服务。

网站构建脚本会处理 `game.html`，并根据游戏资源生成 Service Worker 缓存清单。音乐按需缓存，首次打开不会一次性下载全部曲目。人物素材和配乐的公网使用须以权利人授权范围为准。

## 当前 Beta 内容

- 第一人称酒馆探索与流萤交互
- 6 轮对局、3 杯选择、留杯与越轨换杯
- 饮品、酒诡卡、醉意结算和本地存档
- 醉意分段音乐、失败 / 平局 / 普通胜利 / 隐藏结局
- 移动端摇杆和触控环视

游戏存档使用浏览器 `localStorage`，清除站点数据会重置进度。
