#!/usr/bin/env bash
# 萨姆萤光灯 · 服务器部署 / 更新
# ============================================================
# 在服务器上（root）执行：
#   bash /srv/samlamp/app/deploy/deploy.sh
#
# 干的事：
#   1. 拉最新代码（首次会 clone），保留上次同步到的投稿列表
#   2. 跑 build.mjs：同步 B 站投稿 + 生成带哈希的静态资源
#   3. 装 systemd 服务
#   4. 装 Caddy 配置
#   5. 装每日备份
#   6. 装每日投稿同步
#   7. 自检
#
# 数据在 /srv/samlamp/data/blob.db，本脚本永远不碰它。
# ============================================================
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin

APP=/srv/samlamp/app
DATA=/srv/samlamp/data
REPO=https://github.com/samlamp0619/firefly-site.git
VIDEOS_CACHE=/var/cache/samlamp-videos.js

# 同一时间只允许一个部署在跑：手动和每天定时都会调到这里。
# re-exec 时要把 9 号 fd 关掉，否则新进程会等自己持有的锁，直接卡死。
exec 9>/var/lock/samlamp-deploy.lock
if ! flock -w 300 9; then
	echo "另一个部署正在跑，等了 5 分钟仍未结束，先退出"
	exit 1
fi

echo "═══ 1/7  代码"
if [ ! -d "$APP/.git" ]; then
	mkdir -p "$APP"
	git clone "$REPO" "$APP"
fi
cd "$APP"

# 拉代码会把 deploy.sh 自己也换掉，可 Bash 已经把旧内容读进内存了。
# 记一下前后指纹，变了就带着新版本重新跑一次，省得手动执行两遍。
SELF_BEFORE=$(md5sum "$APP/deploy/deploy.sh" 2>/dev/null | cut -d' ' -f1 || true)

# videos.js 每天会被同步脚本改写，但不在 git 里提交，
# reset --hard 会把它恢复成仓库里那份（往往是旧的）。
# 先存一份，等 reset 完再按 updated 时间挑新的。
if [ -f "$APP/videos.js" ]; then
	mkdir -p "$(dirname "$VIDEOS_CACHE")"
	cp -a "$APP/videos.js" "$VIDEOS_CACHE" 2>/dev/null || true
fi

git fetch origin --quiet
git reset --hard origin/main >/dev/null
# 清掉上次构建留下的哈希文件，否则会越攒越多
git clean -fdx >/dev/null
echo "    $(git log --oneline -1)"

if [ -f "$VIDEOS_CACHE" ]; then
	last=$(grep -o '"updated": "[^"]*"' "$VIDEOS_CACHE" 2>/dev/null | head -1 | cut -d'"' -f4 || true)
	repo=$(grep -o '"updated": "[^"]*"' "$APP/videos.js" 2>/dev/null | head -1 | cut -d'"' -f4 || true)
	# 格式固定是 YYYY-MM-DD HH:MM，字典序就是时间序
	if [ -n "$last" ] && [ -n "$repo" ] && [ "$last" \> "$repo" ]; then
		cp -a "$VIDEOS_CACHE" "$APP/videos.js"
		echo "    沿用上次同步的投稿列表（$last，仓库里是 $repo）"
	fi
fi

SELF_AFTER=$(md5sum "$APP/deploy/deploy.sh" 2>/dev/null | cut -d' ' -f1 || true)
if [ -n "$SELF_BEFORE" ] && [ -n "$SELF_AFTER" ] && [ "$SELF_BEFORE" != "$SELF_AFTER" ] && [ -z "${DEPLOY_REEXEC:-}" ]; then
	echo "    部署脚本自己有更新，用新版本重跑一遍"
	DEPLOY_REEXEC=1 exec bash "$APP/deploy/deploy.sh" "$@" 9>&-
fi

echo "═══ 2/7  构建（顺带同步 B 站投稿）"
# --experimental-sqlite 是给 Node 22 用的：build.mjs 会读本地库里的访客数
node --experimental-sqlite --no-warnings build.mjs 2>&1 | tail -6

echo "═══ 3/7  后端服务"
mkdir -p "$DATA"
chmod 750 "$DATA"
# 头像等上传文件放这里，和 app 目录分开，git clean 不会碰到
mkdir -p /srv/samlamp/uploads/avatars
chmod 755 /srv/samlamp/uploads /srv/samlamp/uploads/avatars

# SMTP 配置单独存一份，**已存在就不动**，升级代码不会把授权码冲掉
mkdir -p /etc/samlamp
if [ ! -f /etc/samlamp/smtp.env ]; then
	cat > /etc/samlamp/smtp.env <<'SMTPEOF'
# 注册验证码的发件配置。填完执行：
#   systemctl daemon-reload && systemctl restart samlamp
# 不填也能跑，只是注册时会提示「邮件服务还没配置」。
#
# QQ 邮箱：设置 → 账户 → 开启 SMTP，拿到「授权码」（不是登录密码）
# 163 邮箱：设置 → POP3/SMTP/IMAP → 开启，同样用授权码
#
# 去掉下面几行前面的 # 再填值。
#SAMLAMP_SMTP_HOST=smtp.qq.com
#SAMLAMP_SMTP_PORT=465
#SAMLAMP_SMTP_USER=你的账号@qq.com
#SAMLAMP_SMTP_PASS=授权码
#SAMLAMP_SMTP_FROM=你的账号@qq.com
#SAMLAMP_SMTP_NAME=萨姆萤光灯
SMTPEOF
	chmod 600 /etc/samlamp/smtp.env
	echo "    /etc/samlamp/smtp.env 已创建（还没填 SMTP）"
else
	echo "    /etc/samlamp/smtp.env 已存在，保持不动"
fi

# 社区 AI 审查的 key，同样只在不存在时创建
if [ ! -f /etc/samlamp/ai.env ]; then
	cat > /etc/samlamp/ai.env <<'AIEOF'
# 社区内容审查（DeepSeek）。填完执行：
#   systemctl daemon-reload && systemctl restart samlamp
# 不填就等于关掉审查：发帖照常，只是不做内容判断。
#
# 去 https://platform.deepseek.com 拿 key（sk- 开头）
#SAMLAMP_DEEPSEEK_KEY=sk-xxxxxxxxxxxxxxxx
#SAMLAMP_DEEPSEEK_BASE=https://api.deepseek.com
#SAMLAMP_DEEPSEEK_MODEL=deepseek-chat
AIEOF
	chmod 600 /etc/samlamp/ai.env
	echo "    /etc/samlamp/ai.env 已创建（还没填 DeepSeek key）"
else
	echo "    /etc/samlamp/ai.env 已存在，保持不动"
fi
install -m 644 deploy/samlamp.service /etc/systemd/system/samlamp.service
systemctl daemon-reload
systemctl enable samlamp >/dev/null 2>&1 || true
systemctl restart samlamp
sleep 2
systemctl is-active --quiet samlamp && echo "    samlamp: active" || {
	echo "    后端起不来：journalctl -u samlamp -n 50"
	exit 1
}

echo "═══ 4/7  Caddy"
install -m 644 deploy/Caddyfile /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1
systemctl enable caddy >/dev/null 2>&1 || true
systemctl reload caddy 2>/dev/null || systemctl restart caddy
sleep 2
systemctl is-active --quiet caddy && echo "    caddy: active" || {
	echo "    Caddy 起不来：journalctl -u caddy -n 50"
	exit 1
}

echo "═══ 5/7  每日备份"
install -m 755 deploy/backup.sh /usr/local/bin/samlamp-backup
install -m 644 deploy/backup.mjs /usr/local/bin/samlamp-backup.mjs
mkdir -p /srv/samlamp/backup
chmod 700 /srv/samlamp/backup
printf '%s\n' \
	'# 萨姆萤光灯：每天 04:12 备一份 SQLite，保留 14 天' \
	'12 4 * * * root /usr/local/bin/samlamp-backup >> /var/log/samlamp-backup.log 2>&1' \
	> /etc/cron.d/samlamp-backup
chmod 644 /etc/cron.d/samlamp-backup
echo "    /etc/cron.d/samlamp-backup 已装"

echo "═══ 6/7  每日投稿同步"
install -m 755 deploy/refresh.sh /usr/local/bin/samlamp-refresh
printf '%s\n' \
	'# 萨姆萤光灯：每天 03:45 同步一次 B 站投稿，然后重新构建' \
	'45 3 * * * root /usr/local/bin/samlamp-refresh >> /var/log/samlamp-refresh.log 2>&1' \
	> /etc/cron.d/samlamp-refresh
chmod 644 /etc/cron.d/samlamp-refresh
echo "    /etc/cron.d/samlamp-refresh 已装"

echo "═══ 7/7  自检"
# 走 HTTPS 且伪造 Host，否则会被 308 跳到 https://samlamp.top 拿不到真实状态码
for p in / /settings.html /api/health /styles.css; do
	printf "    %-16s %s\n" "$p" "$(curl -sk -o /dev/null -m 8 -w '%{http_code}' \
		--resolve samlamp.top:443:127.0.0.1 "https://samlamp.top$p")"
done
# 后端直连，排除 Caddy 的因素
printf "    %-16s %s\n" "backend :3000" "$(curl -s -o /dev/null -m 8 -w '%{http_code}' http://127.0.0.1:3000/api/health)"

VIDEOS_UPDATED=$(grep -o '"updated": "[^"]*"' "$APP/videos.js" 2>/dev/null | head -1 | cut -d'"' -f4 || true)
VIDEOS_TOTAL=$(grep -o '"total": [0-9]*' "$APP/videos.js" 2>/dev/null | head -1 | grep -o '[0-9]*' || true)
echo "    投稿列表：${VIDEOS_TOTAL:-?} 个，同步于 ${VIDEOS_UPDATED:-?}"

echo ""
echo "完成。日志：journalctl -u samlamp -f  /  journalctl -u caddy -f"
echo "      同步记录：tail -f /var/log/samlamp-refresh.log"
