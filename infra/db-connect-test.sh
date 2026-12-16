#!/bin/bash
# RDS への接続テスト。サーバーの中で動かす。
#
# 使い方: bash db-connect-test.sh <app|outsider> <RDS のホスト名> [リージョン]
#   app      … ウェブサーバー。接続できることと、守りの重ね（誤ったパスワード・暗号化なし）を確かめる
#   outsider … 部外者役。届かないこと、パスワードを読めないことを確かめる
#
# パスワードは、画面にも記録にも出さない
# 前提（app）：管理者のパスワードを使う。EC2 はふだん読めないので（iam.tf）、
#   Terraform で allow_admin_password_read = true にして apply してから流し、終わったら false に戻す
set -uo pipefail

role="${1:?app か outsider を指定してください}"
host="${2:?RDS のホスト名を指定してください}"
region="${3:-ap-northeast-1}"
param="/taskboard/db/master-password"
ca="/etc/pki/rds/${region}-bundle.pem"
failed=0

ok() { echo "OK  $1"; }
ng() {
  echo "NG  $1"
  failed=1
}

# 5432 番に5秒以内につながれば 0、時間切れなら 124
reach() {
  timeout 5 bash -c 'exec 3<>"/dev/tcp/$1/5432"' _ "$host" 2>/dev/null
}

# 1行にまとめたエラー文
oneline() { tr '\n' ' ' | cut -c1-220; }

echo "== 役割: ${role}"
echo "接続先の名前は、内側の住所 $(getent hosts "$host" | awk '{print $1}') になる"

case "$role" in
app)
  if reach; then ok "5432 番に届く"; else ng "5432 番に届かない"; fi

  if ! PGPASSWORD=$(aws ssm get-parameter --region "$region" --name "$param" \
    --with-decryption --query Parameter.Value --output text); then
    ng "パスワードを読み出せない"
    exit 1
  fi
  export PGPASSWORD
  ok "パスワードを読み出せた（長さ ${#PGPASSWORD} 文字。値は表示しない）"

  base="host=$host port=5432 dbname=taskboard user=taskboard_admin connect_timeout=10"
  secure="$base sslmode=verify-full sslrootcert=$ca"

  if result=$(psql "$secure" -X -q -At -v ON_ERROR_STOP=1 \
    -c "select '版: ' || current_setting('server_version')" \
    -c "select '暗号化: ssl=' || ssl || ' ' || version from pg_stat_ssl where pid = pg_backend_pid()" \
    -c "create temp table connect_test (id int, title text)" \
    -c "insert into connect_test values (1, '接続テスト')" \
    -c "select '読み出し: ' || id || ' ' || title from connect_test" 2>&1); then
    ok "暗号化（verify-full）で接続し、書き込みと読み出しができた"
    echo "$result" | sed 's/^/    /'
  else
    ng "正しい接続に失敗: $(echo "$result" | oneline)"
  fi

  if result=$(PGPASSWORD=wrong-password-for-test psql "$secure" -X -At -c "select 1" 2>&1); then
    ng "間違ったパスワードで接続できてしまった"
  elif echo "$result" | grep -q "password authentication failed"; then
    ok "間違ったパスワードは拒否: $(echo "$result" | oneline)"
  else
    ng "想定と違う理由で失敗: $(echo "$result" | oneline)"
  fi

  if result=$(psql "$base sslmode=disable" -X -At -c "select 1" 2>&1); then
    ng "暗号化なしで接続できてしまった"
  elif echo "$result" | grep -q "no encryption"; then
    ok "暗号化なしの接続は拒否: $(echo "$result" | oneline)"
  else
    ng "想定と違う理由で失敗: $(echo "$result" | oneline)"
  fi
  unset PGPASSWORD

  # このサーバーが読めるのは、DB のパスワードの項目だけ（ふだんはアプリ用の1項目。
  # allow_admin_password_read = true の間は、管理者用も入れて2項目）。ほかの項目は読めないはず
  if result=$(aws ssm get-parameter --region "$region" \
    --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 2>&1 >/dev/null); then
    ng "許可していない項目まで読めた"
  elif echo "$result" | grep -q "AccessDenied"; then
    ok "許可していない項目は読めない（AccessDenied）"
  else
    ng "想定と違う理由で失敗: $(echo "$result" | oneline)"
  fi
  ;;

outsider)
  # 通信そのものはできるサーバーだと、先に確かめる
  if curl -s -m 10 -o /dev/null https://checkip.amazonaws.com; then
    ok "このサーバーは外と通信できる"
  else
    ng "このサーバーは外と通信できない（テストにならない）"
  fi

  reach
  status=$?
  if [ "$status" -eq 124 ]; then
    ok "5432 番は時間切れで届かない（ファイアウォールが黙って捨てている）"
  elif [ "$status" -eq 0 ]; then
    ng "部外者が 5432 番に届いてしまった"
  else
    ng "時間切れ以外の理由で失敗（終了コード ${status}）"
  fi

  if result=$(aws ssm get-parameter --region "$region" --name "$param" \
    --with-decryption 2>&1 >/dev/null); then
    ng "部外者がパスワードを読めてしまった"
  elif echo "$result" | grep -q "Unable to locate credentials"; then
    # 通信の失敗や名前の間違いを「守れた」と数えないように、理由まで確かめる
    ok "権限がないのでパスワードは読めない: $(echo "$result" | oneline)"
  else
    ng "想定と違う理由で失敗: $(echo "$result" | oneline)"
  fi
  ;;

*)
  echo "役割は app か outsider です" >&2
  exit 2
  ;;
esac

exit "$failed"
