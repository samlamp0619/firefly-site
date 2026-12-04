#!/usr/bin/env bash
# 萨姆萤光灯 · 服务器部署 / 更新
# ============================================================
# 在服务器上（root）执行：
#   bash /srv/samlamp/app/deploy/deploy.sh
#
# 干的事：
#   1. 拉最新代码（首次会 clone）
#   2. 跑 build.mjs 生成带哈希的静态资源
#   3. 装 systemd 服务、Caddy 配置
#   4. 自检
#
# 数据在 /srv/samlamp/data/blob.db，本脚本永远不碰它。
# ============================================================
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin

APP=/srv/samlamp/app
DATA=/srv/samlamp/data
REPO=https://github.com/samlamp0619/firefly-site.git

echo "═══ 1/5  代码"
if [ ! -d "$APP/.git" ]; then
	mkdir -p "$APP"
	git clone "$REPO" "$APP"
fi
cd "$APP"
git fetch origin --quiet
git reset --hard origin/main >/dev/null
# 清掉上次构建留下的哈希文件，否则会越攒越多
git clean -fdx >/dev/null
echo "    $(git log --oneline -1)"

echo "═══ 2/5  构建"
node build.mjs 2>&1 | tail -5

echo "═══ 3/5  后端服务"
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

echo "═══ 4/5  Caddy"
install -m 644 deploy/Caddyfile /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1
systemctl enable caddy >/dev/null 2>&1 || true
systemctl reload caddy 2>/dev/null || systemctl restart caddy
sleep 2
systemctl is-active --quiet caddy && echo "    caddy: active" || {
	echo "    Caddy 起不来：journalctl -u caddy -n 50"
	exit 1
}

echo "═══ 5/5  自检"
for p in / /settings.html /api/health /styles.css; do
	printf "    %-16s %s\n" "$p" "$(curl -s -o /dev/null -m 8 -w '%{http_code}' "http://127.0.0.1$p")"
done

echo ""
echo "完成。域名已指向本机时，Caddy 会自动签 HTTPS 证书。"
echo "日志：journalctl -u samlamp -f  /  journalctl -u caddy -f"
