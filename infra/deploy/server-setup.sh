#!/bin/bash
# EC2 の中の準備。何度流しても、同じ結果になる（すでにあるものは作り直さない）。
#
# 使い方（Mac から。鍵と指紋の指定は deploy.sh と同じ。指紋の記録のしかたは deploy.sh の先頭）：
#   opts=(-i ~/.ssh/taskboard-aws -o IdentitiesOnly=yes
#         -o UserKnownHostsFile=$HOME/.ssh/known_hosts_taskboard -o HostKeyAlias=taskboard-ec2
#         -o StrictHostKeyChecking=yes)
#   scp "${opts[@]}" -r infra/deploy ec2-user@<EC2のIP>:/tmp/taskboard-deploy   # ファイルを送る（秘密は入っていない）
#   ssh "${opts[@]}" ec2-user@<EC2のIP> 'sudo bash /tmp/taskboard-deploy/server-setup.sh'
# 元に戻すとき：
#   ssh "${opts[@]}" ec2-user@<EC2のIP> 'sudo bash /tmp/taskboard-deploy/server-setup.sh --undo'
#
# やること：①swap 1GB ②実行用ユーザー taskboard ③フォルダ ④設定ファイル（パスワードなし）
#           ⑤起動用スクリプトと systemd ⑥画面の仮のページ ⑦Nginx の設定（検査が通ったときだけ反映）
# アプリ（jar・画面）は置かない。それは deploy.sh の仕事。この段階では taskboard は起動しない（有効にするだけ）。
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
region="${AWS_REGION:-ap-northeast-1}"
swapfile="/swapfile"
nginx_conf="/etc/nginx/default.d/taskboard.conf"
unit="/etc/systemd/system/taskboard.service"

ok() { echo "OK  $*"; }
ng() { echo "NG  $*"; exit 1; }

[ "$(id -u)" -eq 0 ] || ng "root（sudo）で実行してください"

# ---------------------------------------------------------------- 元に戻す
if [ "${1:-}" = "--undo" ]; then
  systemctl disable --now taskboard 2>/dev/null || true
  rm -f "$unit" /opt/taskboard/bin/start.sh /etc/taskboard/app.env
  systemctl daemon-reload
  rm -f "$nginx_conf"
  nginx -t && systemctl reload nginx
  if swapon --show=NAME --noheadings | grep -x "$swapfile" > /dev/null; then swapoff "$swapfile"; fi
  sed -i "\|^${swapfile} |d" /etc/fstab
  rm -f "$swapfile"
  ok "サービス・Nginx の設定・swap・設定ファイルを外した（ユーザー taskboard とフォルダは残してある。害はない）"
  exit 0
fi

# ---------------------------------------------------------------- 1. swap 1GB
if ! swapon --show=NAME --noheadings | grep -x "$swapfile" > /dev/null; then
  # 作りかけ（途中で止まった）でも直るように、大きさが違えば作り直し、mkswap は毎回かける（使っていないので安全）
  if [ "$(stat -c %s "$swapfile" 2>/dev/null || echo 0)" != "$((1024 * 1024 * 1024))" ]; then
    dd if=/dev/zero of="$swapfile" bs=1M count=1024 status=none
  fi
  chmod 600 "$swapfile"
  mkswap "$swapfile" > /dev/null
  swapon "$swapfile"
fi
# 再起動したあとも使えるようにする
grep -q "^${swapfile} " /etc/fstab || echo "${swapfile} none swap sw 0 0" >> /etc/fstab
ok "swap：$(free -m | awk '/^Swap:/ {print $2}') MB"

# ---------------------------------------------------------------- 2. 実行用ユーザー（ログインできない）
id taskboard > /dev/null 2>&1 \
  || useradd --system --home-dir /opt/taskboard --shell /sbin/nologin taskboard
ok "実行用ユーザー taskboard"

# ---------------------------------------------------------------- 3. フォルダ
install -d -m 755 /opt/taskboard /opt/taskboard/bin /opt/taskboard/releases
install -d -m 755 /var/www/taskboard /var/www/taskboard/releases
install -d -m 750 -o root -g taskboard /etc/taskboard
ok "フォルダ：/opt/taskboard /var/www/taskboard /etc/taskboard"

# ---------------------------------------------------------------- 4. 設定ファイル（接続先は application-production.yml の中。パスワードはどこにも書かない）
umask 027
cat > /etc/taskboard/app.env <<EOF
# TaskBoard の環境変数。パスワードは書かない（start.sh が SSM から読む）
SPRING_PROFILES_ACTIVE=production
AWS_REGION=${region}
JAVA_TOOL_OPTIONS=-Xms128m -Xmx320m -XX:MaxMetaspaceSize=128m
EOF
chown root:taskboard /etc/taskboard/app.env
chmod 640 /etc/taskboard/app.env
ok "/etc/taskboard/app.env（パスワードなし）"

# ---------------------------------------------------------------- 5. 起動用スクリプトと systemd
install -m 755 -o root -g root "$here/start.sh" /opt/taskboard/bin/start.sh
install -m 644 -o root -g root "$here/taskboard.service" "$unit"
systemctl daemon-reload
systemctl enable taskboard > /dev/null 2>&1
ok "systemd：taskboard.service を有効にした（まだ起動しない。起動は jar を置いてから）"

# ---------------------------------------------------------------- 6. 画面の仮のページ（本物を置くまでの間、404 にならないように）
if [ ! -e /var/www/taskboard/current ]; then
  install -d -m 755 /var/www/taskboard/releases/initial
  cat > /var/www/taskboard/releases/initial/index.html <<'HTML'
<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><title>TaskBoard</title></head>
<body><p>TaskBoard は準備中です。</p></body></html>
HTML
  chmod 644 /var/www/taskboard/releases/initial/index.html
  ln -sfn /var/www/taskboard/releases/initial /var/www/taskboard/current
fi
ok "画面：/var/www/taskboard/current → $(readlink /var/www/taskboard/current)"

# ---------------------------------------------------------------- 7. Nginx（検査が通ったときだけ反映する）
backup=""
if [ -f "$nginx_conf" ]; then backup="$(mktemp)"; cp "$nginx_conf" "$backup"; fi
install -m 644 -o root -g root "$here/taskboard.nginx.conf" "$nginx_conf"
if nginx -t > /dev/null 2>&1; then
  systemctl reload nginx
  ok "Nginx：設定の検査が通り、反映した"
else
  # 通らなかったら、前の状態に戻して止まる
  if [ -n "$backup" ]; then cp "$backup" "$nginx_conf"; else rm -f "$nginx_conf"; fi
  nginx -t || true
  ng "Nginx の設定の検査が通らなかった。元に戻した"
fi

# ---------------------------------------------------------------- 確認
echo "---- 確認"
[ "$(free -m | awk '/^Swap:/ {print $2}')" -ge 1000 ] && ok "swap が 1GB ある" || ng "swap が足りない"
[ "$(systemctl is-enabled taskboard)" = "enabled" ] && ok "taskboard は、起動し直しても自動で始まる" || ng "taskboard が有効になっていない"
[ "$(grep -ci password /etc/taskboard/app.env)" = "0" ] && ok "app.env にパスワードの記述がない" || ng "app.env にパスワードの記述がある"
# reload は少し遅れて効く。新しい設定で応答するまで、最大10秒待ってから判断する
page=""
for _ in $(seq 1 10); do
  if curl -s http://127.0.0.1/ | grep "TaskBoard" > /dev/null; then page="ok"; break; fi
  sleep 1
done
[ "$page" = "ok" ] && ok "画面（TaskBoard のページ）が返る" || ng "画面が TaskBoard のページにならない（Nginx の初期画面のまま？）"

# API が動いていれば 200、まだ動いていなければ 502（中継は効いているが、相手がいない）
if systemctl is-active --quiet taskboard; then expect="200"; else expect="502"; fi
code=""
for _ in $(seq 1 10); do
  code="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1/api/boards)"
  [ "$code" = "$expect" ] && break
  sleep 1
done
[ "$code" = "$expect" ] && ok "/api は中継されている：HTTP ${code}（想定どおり）" || ng "/api の応答が想定と違う：HTTP ${code}（想定は ${expect}）"
# 8080 番は、この中（127.0.0.1）だけで待ち受ける。外向き（0.0.0.0 など）で開いていたら危ない
# Java は 127.0.0.1 を「[::ffff:127.0.0.1]」と書くことがある。どちらも中だけなので、外向きには数えない
if ss -ltn | awk '{print $4}' | grep -E ':8080$' | grep -vE '^(\[::ffff:)?127\.0\.0\.1\]?:' > /dev/null; then
  ng "8080 番が、外向きに開いている"
else
  ok "8080 番は、外向きには開いていない"
fi
echo "完了：すべて期待どおり"
