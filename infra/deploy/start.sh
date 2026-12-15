#!/bin/bash
# systemd（taskboard.service）から呼ばれて、アプリを起動する。サーバーの /opt/taskboard/bin/start.sh に置く。
#
# パスワードの扱い：
#   EC2 の権限（IAM ロール）で SSM からアプリ用の DB パスワードを読み、環境変数だけに入れて Java を起動する。
#   ファイルにも、コマンドの引数にも書かない。画面にもログにも出さない。
#   Spring Boot は、application-production.yml の ${TASKBOARD_DB_PASSWORD} でこの環境変数を読む。
set -euo pipefail

: "${AWS_REGION:?AWS_REGION が設定されていません（/etc/taskboard/app.env を確認）}"

TASKBOARD_DB_PASSWORD="$(aws ssm get-parameter \
  --region "$AWS_REGION" \
  --name /taskboard/db/app-password \
  --with-decryption \
  --query Parameter.Value \
  --output text)"
export TASKBOARD_DB_PASSWORD

# exec：このスクリプトを Java に置き換える（systemd が見るのは Java のプロセスになる）
exec /usr/bin/java -jar /opt/taskboard/current/app.jar
