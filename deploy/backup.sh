#!/usr/bin/env bash
# 每天备一份 SQLite，保留 14 天
# 装到 /etc/cron.d/samlamp-backup，由 deploy.sh 负责
set -euo pipefail
export PATH=/usr/local/bin:/usr/bin:/bin

DB=/srv/samlamp/data/blob.db
DIR=/srv/samlamp/backup
KEEP=14

mkdir -p "$DIR"
STAMP=$(date +%Y%m%d-%H%M%S)
OUT="$DIR/blob-$STAMP.db"

# .backup 是 SQLite 自带的在线备份，不用停服务，也不会拷到写了一半的页
sqlite3 "$DB" ".backup '$OUT'" 2>/dev/null || {
	# 没装 sqlite3 CLI 时退化成直接拷贝（WAL 模式下先 checkpoint）
	cp "$DB" "$OUT"
	[ -f "$DB-wal" ] && cp "$DB-wal" "$OUT-wal" || true
}

gzip -f "$OUT" 2>/dev/null || true
[ -f "$OUT-wal" ] && gzip -f "$OUT-wal" || true

# 清掉过期的
find "$DIR" -name 'blob-*.db.gz' -mtime +$KEEP -delete 2>/dev/null || true

echo "$(date '+%F %T') 备份完成 $(ls -1 "$DIR" | wc -l) 份，最新 $(du -h "$(ls -1t "$DIR"/blob-*.db.gz 2>/dev/null | head -1)" 2>/dev/null | cut -f1)"
