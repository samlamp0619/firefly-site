#!/usr/bin/env bash
# 每天备一份 SQLite，保留 14 天
# 装到 /etc/cron.d/samlamp-backup，由 deploy.sh 负责
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin

DIR=/srv/samlamp/backup
KEEP=14

mkdir -p "$DIR"

# VACUUM INTO 在线备份，不用停服务
OUT=$(node --experimental-sqlite --no-warnings /usr/local/bin/samlamp-backup.mjs)
gzip -f "$OUT"

# 清掉过期的
find "$DIR" -name 'blob-*.db.gz' -mtime +$KEEP -delete 2>/dev/null || true

TOTAL=$(ls -1 "$DIR"/blob-*.db.gz 2>/dev/null | wc -l | tr -d ' ')
LATEST=$(ls -1t "$DIR"/blob-*.db.gz 2>/dev/null | head -1)
echo "$(date '+%F %T') 备份完成 ${TOTAL} 份，最新 $(du -h "$LATEST" 2>/dev/null | cut -f1)"
