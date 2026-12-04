#!/usr/bin/env bash
# 每天拉一次最新投稿，然后重新构建静态页
# ============================================================
# 由 /etc/cron.d/samlamp-refresh 在 03:45 调用：
#   /usr/local/bin/samlamp-refresh >> /var/log/samlamp-refresh.log 2>&1
#
# 为什么整条 deploy.sh 都要跑：
#   build.mjs 会给资源文件名加内容哈希，并改写 HTML 里的引用。
#   只更新 videos.js 的话，HTML 仍然指向 videos.<旧哈希>.js，改动根本不会生效。
#   所以每次同步都必须「reset 回未哈希的 HTML → 重新构建」。
#
# 锁在 deploy.sh 里，这里不重复加，免得自己等自己。
# ============================================================
set -uo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin

APP=/srv/samlamp/app

if [ ! -f "$APP/deploy/deploy.sh" ]; then
	echo "$(date '+%F %T') 找不到 $APP/deploy/deploy.sh，跳过"
	exit 1
fi

echo ""
echo "════════ $(date '+%F %T') 定时同步开始 ════════"
bash "$APP/deploy/deploy.sh"
code=$?
echo "════════ $(date '+%F %T') 结束，退出码 $code ════════"

# 日志别无限长：超过 2MB 就只留最后 2000 行
LOG=/var/log/samlamp-refresh.log
if [ -f "$LOG" ] && [ "$(stat -c%s "$LOG")" -gt 2097152 ]; then
	tail -n 2000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi

exit $code
