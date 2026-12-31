#!/usr/bin/env bash
# 以 root 运行。日常部署只检查既有凭据；首次安装需显式执行 --init-admin。
set -euo pipefail
umask 077
test "$(id -u)" -eq 0
account=samlamp-web
data=/srv/samlamp/data
upload=/srv/samlamp/uploads
install -d -o root -g root -m 0700 /etc/samlamp /root/.samlamp
admin=/etc/samlamp/web-admin.env
if [[ "${1:-}" == --init-admin ]]; then
  # 仅首次初始化；既有令牌不会在每日部署时被重新生成。
  python3 - <<'PY'
import hashlib, secrets
from pathlib import Path
out = Path('/root/.samlamp/web-admin-token')
env = Path('/etc/samlamp/web-admin.env')
if out.exists() or env.exists():
    raise SystemExit('Administrator credentials already provisioned')
token = secrets.token_hex(32)
with out.open('x') as handle:
    handle.write(token+'\n')
with env.open('x') as handle:
    handle.write('SAMLAMP_ADMIN_SHA256='+hashlib.sha256(token.encode()).hexdigest()+'\n')
PY
fi
test -f "$admin" && test ! -L "$admin" || { echo 'Missing web-admin.env: bootstrap separately with --init-admin' >&2; exit 1; }
grep -Eq '^SAMLAMP_ADMIN_SHA256=[0-9a-f]{64}$' "$admin"
chown root:root "$admin"
chmod 0600 "$admin"
key=/root/.samlamp/direct-chat.key
if [[ ! -e "$key" && ! -e "$data/blob.db" ]]; then
  (set -C; head -c 32 /dev/urandom > "$key")
fi
# 已有库绝不替换密钥，否则历史 AI 设置将无法解密。
[[ -f "$key" && ! -L "$key" && $(stat -c %s "$key") == 32 ]]
chmod 0600 "$key"
if ! id "$account" >/dev/null 2>&1; then
  useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$account"
fi
[[ $(id -u "$account") != 0 && $(id -gn "$account") == "$account" ]]
install -d -o root -g "$account" -m 1770 "$data"
install -d -o root -g root -m 0755 "$upload"
install -d -o "$account" -g "$account" -m 0755 "$upload/avatars" "$upload/files"
for f in "$data/blob.db" "$data/blob.db-wal" "$data/blob.db-shm"; do
  if [[ -e "$f" ]]; then
    [[ -f "$f" && ! -L "$f" && $(stat -c %h "$f") == 1 ]]
    chown "$account:$account" "$f"
    chmod 0600 "$f"
  fi
done
find "$data" -maxdepth 1 -type f -user root -name 'blob.db.bak.*' -exec chmod 0600 {} +
