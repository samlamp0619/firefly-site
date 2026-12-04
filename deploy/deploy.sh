#!/usr/bin/env bash
# 萨姆萤光灯 · 服务器部署 / 更新
# ============================================================
# 在服务器上（root）执行：
#   bash /srv/samlamp/app/deploy/deploy.sh
#
# 干的事：
#   1. 拉最新代码（首次会 clone）
#   2. 跑 build.mjs 生成带哈希的静态资源
#   3. 装 systemd 服务
#   4. 装 Caddy 配置
#   5. 装每日备份
#   6. 自检
#
# 数据在 /srv/samlamp/data/blob.db，本脚本永远不碰它。
# ============================================================
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin

APP=/srv/samlamp/app
DATA=/srv/samlamp/data
REPO=https://github.com/samlamp0619/firefly-site.git

echo "═══ 1/6  代码"
if [ ! -d "$APP/.git" ]; then
	mkdir -p "$APP"
	git clone "$REPO" "$APP"
fi
cd "$APP"

# 拉代码会把 deploy.sh 自己也换掉，可 Bash 已经把旧内容读进内存了。
# 记一下前后指纹，变了就带着新版本重新跑一次，省得手动执行两遍。
SELF_BEFORE=$(md5sum "$APP/deploy/deploy.sh" 2>/dev/null | cut -d' ' -f1 || true)

git fetch origin --quiet
git reset --hard origin/main >/dev/null
# 清掉上次构建留下的哈希文件，否则会越攒越多
git clean -fdx >/dev/null
echo "    $(git log --oneline -1)"

SELF_AFTER=$(md5sum "$APP/deploy/deploy.sh" 2>/dev/null | cut -d' ' -f1 || true)
if [ -n "$SELF_BEFORE" ] && [ -n "$SELF_AFTER" ] && [ "$SELF_BEFORE" != "$SELF_AFTER" ] && [ -z "${DEPLOY_REEXEC:-}" ]; then
	echo "    部署脚本自己有更新，用新版本重跑一遍"
	DEPLOY_REEXEC=1 exec bash "$APP/deploy/deploy.sh" "$@"
fi

echo "═══ 2/6  构建"
node build.mjs 2>&1 | tail -5

echo "═══ 3/6  后端服务"
mkdir -p "$DATA"
chmod 750 "$DATA"
install -m 644 deploy/samlamp.service /etc/systemd/system/samlamp.service
systemctl daemon-reload
systemctl enable samlamp >/dev/null 2>&1 || true
systemctl restart samlamp
sleep 2
systemctl is-active --quiet samlamp && echo "    samlamp: active" || {
	echo "    后端起不来：journalctl -u samlamp -n 50"
	exit 1
}

echo "═══ 4/6  Caddy"
install -m 644 deploy/Caddyfile /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1
systemctl enable caddy >/dev/null 2>&1 || true
systemctl reload caddy 2>/dev/null || systemctl restart caddy
sleep 2
systemctl is-active --quiet caddy && echo "    caddy: active" || {
	echo "    Caddy 起不来：journalctl -u caddy -n 50"
	exit 1
}

echo "═══ 5/6  每日备份"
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

echo "═══ 6/6  自检"
# 走 HTTPS 且伪造 Host，否则会被 308 跳到 https://samlamp.top 拿不到真实状态码
for p in / /settings.html /api/health /styles.css; do
	printf "    %-16s %s\n" "$p" "$(curl -sk -o /dev/null -m 8 -w '%{http_code}' \
		--resolve samlamp.top:443:127.0.0.1 "https://samlamp.top$p")"
done
# 后端直连，排除 Caddy 的因素
printf "    %-16s %s\n" "backend :3000" "$(curl -s -o /dev/null -m 8 -w '%{http_code}' http://127.0.0.1:3000/api/health)"

echo ""
echo "完成。日志：journalctl -u samlamp -f  /  journalctl -u caddy -f"
