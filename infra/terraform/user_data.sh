#!/bin/bash
# サーバーを作った最初の起動で、1回だけ動く準備。
# 記録はサーバーの /var/log/cloud-init-output.log で見られる
set -euxo pipefail

# 1. 消し忘れ対策：起動するたびに、一定の時間がたったら停止する。
#    あとの手順が失敗しても停止するように、いちばん先に入れる
cat > /etc/systemd/system/auto-stop.service <<'UNIT'
[Unit]
Description=Stop this instance after a fixed time

[Service]
Type=oneshot
ExecStart=/usr/sbin/shutdown -h +${auto_stop_minutes}

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now auto-stop.service

# 2. 使うソフトを入れる
dnf install -y \
  java-25-amazon-corretto-devel \
  nodejs22 nodejs22-npm \
  nginx \
  postgresql17 \
  unzip zip tar gzip xz bzip2

# 3. RDS が本物かを確かめるための証明書（AWS の公式の配布場所から）
install -d -m 755 /etc/pki/rds
curl -fsSL --retry 5 \
  -o /etc/pki/rds/${region}-bundle.pem \
  https://truststore.pki.rds.amazonaws.com/${region}/${region}-bundle.pem
chmod 644 /etc/pki/rds/${region}-bundle.pem

# 4. Nginx を起動し、サーバーを起動し直しても動くようにする
systemctl enable --now nginx
