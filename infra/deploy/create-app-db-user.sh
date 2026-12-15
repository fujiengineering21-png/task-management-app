#!/bin/bash
# RDS に、アプリ専用の DB ユーザー（taskboard_app）を作る。EC2 の中で動かす。
#
# 使い方（Mac から。パスワードのファイルはサーバーに作らない）：
#   ssh -i ~/.ssh/taskboard-aws ec2-user@<EC2のIP> 'bash -s -- <RDSのホスト名>' < infra/deploy/create-app-db-user.sh
#   RDSのホスト名は、terraform output -raw db_endpoint の値
#
# 元に戻すとき（アプリを止めたあとで。そのユーザーが作ったテーブル＝データも消える）：
#   ... 'bash -s -- <RDSのホスト名> --drop' < infra/deploy/create-app-db-user.sh
#
# 前提：EC2 は、ふだん管理者のパスワードを読めない（iam.tf）。このスクリプトを流す前に、
#   Terraform で allow_admin_password_read = true にして apply し、終わったら false に戻して apply する
#
# パスワードの扱い：
#   管理者用とアプリ用の2つを、EC2 の権限（IAM ロール）で SSM から読み、環境変数だけで渡す。
#   画面には出さない（長さだけ表示）。ファイルにも、コマンドの引数にも書かない。
#   何度流しても同じ結果になる（すでにユーザーがいれば、保存したパスワードに合わせ直す）。
set -euo pipefail

host="${1:?RDS のホスト名を渡してください}"
mode="${2:-create}"
region="${AWS_REGION:-ap-northeast-1}"

db_name="taskboard"
admin_user="taskboard_admin"
app_user="taskboard_app"
admin_param="/taskboard/db/master-password"
app_param="/taskboard/db/app-password"
cert="/etc/pki/rds/${region}-bundle.pem"

ok() { echo "OK  $*"; }
ng() { echo "NG  $*"; exit 1; }

# この台本は標準入力から読まれる。標準入力を読む他のコマンドが台本を食べないよう、すべて </dev/null を付ける
read_param() {
  aws ssm get-parameter --region "$region" --name "$1" --with-decryption \
    --query Parameter.Value --output text </dev/null
}

# --- パスワードを読む（値は表示しない） ---
PGPASSWORD="$(read_param "$admin_param")" || ng "管理者のパスワードを読み出せない"
APP_PASSWORD="$(read_param "$app_param")" || ng "アプリ用のパスワードを読み出せない"
[ "${#PGPASSWORD}" -ge 20 ] || ng "管理者のパスワードが短すぎる"
[ "${#APP_PASSWORD}" -ge 20 ] || ng "アプリ用のパスワードが短すぎる"
export PGPASSWORD APP_PASSWORD
ok "パスワードを2つ読み出した（長さ ${#PGPASSWORD} 文字と ${#APP_PASSWORD} 文字。値は表示しない）"

# 暗号化＋相手が本物の RDS かの確認（verify-full）で接続する
admin_conn="host=${host} port=5432 dbname=${db_name} user=${admin_user} sslmode=verify-full sslrootcert=${cert}"
app_conn="host=${host} port=5432 dbname=${db_name} user=${app_user} sslmode=verify-full sslrootcert=${cert}"

if [ "$mode" = "--drop" ]; then
  # 作ったテーブルごと消す。アプリを止めてから使う
  psql "$admin_conn" -X -q -At -v ON_ERROR_STOP=1 <<'SQL'
DROP OWNED BY taskboard_app;
DROP ROLE taskboard_app;
SQL
  ok "taskboard_app と、そのユーザーが作ったものを削除した"
  exit 0
fi
[ "$mode" = "create" ] || ng "使えるのは、引数なし（作る）か --drop（消す）だけ"

# --- ユーザーを作る ---
# 台本の SQL を、\getenv で環境変数から値を受け取る形にする。パスワードは SQL の文字列として
# 組み立てるが、psql の画面にも出さない（\gexec は、組み立てた文を表示せずに実行する）
# 注意：RDS の設定で log_statement を ddl や all にすると、この文（パスワード入り）がログに残る。
#       今は初期設定（none）なので残らない。設定を変えるときは、先にこのスクリプトの使い方を見直す
psql "$admin_conn" -X -q -At -v ON_ERROR_STOP=1 <<'SQL'
-- 失敗したときに、パスワードを含む文が RDS のログに残らないようにする（効かなければここで止まり、何も変わらない）
SET log_min_error_statement = panic;

\getenv app_pw APP_PASSWORD

-- ユーザーがいなければ作る。付ける権限は ログインだけ（スーパーユーザー・DB 作成・ユーザー作成は付けない）
SELECT format('CREATE ROLE taskboard_app LOGIN PASSWORD %L', :'app_pw')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'taskboard_app') \gexec

-- すでにいるときも、保存したパスワードに合わせ直す
SELECT format('ALTER ROLE taskboard_app PASSWORD %L', :'app_pw') \gexec

-- 使えるのは、この DB への接続と、public スキーマの使用・テーブル作成だけ
GRANT CONNECT ON DATABASE taskboard TO taskboard_app;
GRANT USAGE, CREATE ON SCHEMA public TO taskboard_app;
SQL
ok "アプリ用ユーザー ${app_user} を作った（または、パスワードを合わせ直した）"

# --- 確認 ---
flags="$(psql "$admin_conn" -X -q -At -v ON_ERROR_STOP=1 -c \
  "select rolsuper::text||rolcreatedb::text||rolcreaterole::text||rolreplication::text||rolbypassrls::text from pg_roles where rolname = 'taskboard_app'")"
[ "$flags" = "falsefalsefalsefalsefalse" ] \
  && ok "強い権限（スーパーユーザー・DB 作成・ユーザー作成・レプリケーション・行制限の回避）は付いていない" \
  || ng "強い権限が付いている: ${flags}"

# アプリ用のパスワードで、暗号化つきで接続できる
# （「A && ok」の形は、A が失敗しても set -e で止まらないので、「A || ng」の形にする）
PGPASSWORD="$APP_PASSWORD" psql "$app_conn" -X -q -At -v ON_ERROR_STOP=1 -c \
  "select 'user='||current_user||' ssl='||ssl::text from pg_stat_ssl where pid = pg_backend_pid()" \
  || ng "アプリ用ユーザーで接続できない"
ok "アプリ用ユーザーで verify-full の接続ができた"

# テーブルは作れる（その場で取り消すので、何も残らない）
PGPASSWORD="$APP_PASSWORD" psql "$app_conn" -X -q -At -v ON_ERROR_STOP=1 <<'SQL' || ng "public スキーマにテーブルを作れない"
BEGIN;
CREATE TABLE _permission_check (i int);
ROLLBACK;
SQL
ok "public スキーマにテーブルを作れる（取り消したので残らない）"

# ユーザーは作れない（作れたら危ない）
if result="$(PGPASSWORD="$APP_PASSWORD" psql "$app_conn" -X -q -At -c "create role _must_not_exist" 2>&1)"; then
  ng "アプリ用ユーザーが、別のユーザーを作れてしまった"
else
  case "$result" in
    *"permission denied"*) ok "別のユーザーは作れない（拒否された）" ;;
    *) ng "想定と違うエラー: ${result}" ;;
  esac
fi

# 間違ったパスワードは拒否される
if result="$(PGPASSWORD="wrong-password-for-test" psql "$app_conn" -X -q -At -c "select 1" 2>&1)"; then
  ng "間違ったパスワードで接続できてしまった"
else
  case "$result" in
    *"password authentication failed"*) ok "間違ったパスワードは拒否された" ;;
    *) ng "想定と違うエラー: ${result}" ;;
  esac
fi

echo "完了：すべて期待どおり"
