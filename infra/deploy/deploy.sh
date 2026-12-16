#!/bin/bash
# 手元（Mac）でアプリを組み立てて、EC2 に送り、新しい版に切り替えて起動する。
#
# 使い方（リポジトリのどこからでもよい）：
#   bash infra/deploy/deploy.sh <EC2のIP>              # 組み立てて、送って、切り替える
#   bash infra/deploy/deploy.sh <EC2のIP> --rollback   # 1つ前の版に戻す
# 前提：
#   ・EC2 の中の準備（server-setup.sh）が済んでいる
#   ・backend/src/main/resources/application-production.yml がある（見本は同じ場所の .example）
#   ・JAVA_HOME（Java 25）と npm（Node 22）が使える
#   ・SSH の指紋を ~/.ssh/known_hosts_taskboard に記録してある（別名 taskboard-ec2。IP が変わっても照合できる）
#
# SSH の指紋の記録（EC2 を作ったあと、最初に1回だけ。README 9.3 の順番2より前に行う）：
#   1. 指紋を2か所から取り、同じかを見る（接続先が本物かの確認）
#        aws ec2 get-console-output --instance-id <インスタンスID> --latest --output text \
#          | sed -n '/BEGIN SSH HOST KEY FINGERPRINTS/,/END SSH HOST KEY FINGERPRINTS/p'
#        ssh-keyscan -t ed25519 <EC2のIP> 2>/dev/null | ssh-keygen -lf -
#      ED25519 の行の指紋（SHA256:...）が同じなら本物。
#      起動の記録に指紋が出るのは、作った直後の最初の起動だけのことがある。出なければ、記録せずに止まる
#   2. 同じなら、別名 taskboard-ec2 で記録する（この1回だけ、知らない指紋を受け入れる）
#        ssh -i ~/.ssh/taskboard-aws -o IdentitiesOnly=yes \
#          -o UserKnownHostsFile=$HOME/.ssh/known_hosts_taskboard -o HostKeyAlias=taskboard-ec2 \
#          -o StrictHostKeyChecking=accept-new ec2-user@<EC2のIP> true
#   EC2 を作り直したときは指紋が変わるので、古い記録を消してから 1 からやり直す：
#        ssh-keygen -R taskboard-ec2 -f ~/.ssh/known_hosts_taskboard
#
# 版ごとのフォルダ（/opt/taskboard/releases/<版>、/var/www/taskboard/releases/<版>）に置き、
# 「current」の向きを変えて切り替える。新しい版が起動しなければ、自動で前の版に戻す。
# パスワードは扱わない（サーバーの start.sh が SSM から読む）。
set -euo pipefail

ip="${1:?EC2 の IP を渡してください}"
mode="${2:-deploy}"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
key="${TASKBOARD_SSH_KEY:-$HOME/.ssh/taskboard-aws}"
yml="backend/src/main/resources/application-production.yml"

ssh_opts=(-i "$key" -o IdentitiesOnly=yes
  -o UserKnownHostsFile="$HOME/.ssh/known_hosts_taskboard" -o HostKeyAlias=taskboard-ec2
  -o StrictHostKeyChecking=yes -o ConnectTimeout=15 -o LogLevel=ERROR)
remote() { ssh "${ssh_opts[@]}" "ec2-user@${ip}" "$@"; }

ok() { echo "OK  $*"; }
ng() { echo "NG  $*" >&2; exit 1; }

# ---------------------------------------------------------------- サーバーで動かす手順（変数に入れてから渡す）
# 共通：API が起動して「UP」になるまで待つ（最大3分）
read -r -d '' remote_common <<'COMMON' || true
set -euo pipefail
wait_up() {
  for _ in $(seq 1 90); do
    if curl -fsS http://127.0.0.1:8080/actuator/health 2>/dev/null | grep '"status":"UP"' > /dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}
show_log() {
  echo "---- taskboard の記録（最後の40行）"
  journalctl -u taskboard -n 40 --no-pager
}
COMMON

# 切り替え：引数は新しい版の名前。起動しなければ、自動で前の版に戻す
read -r -d '' remote_switch <<'SWITCH' || true
rel="$1"
chmod 644 "/opt/taskboard/releases/$rel/app.jar"
find "/var/www/taskboard/releases/$rel" -type d -exec chmod 755 {} +
find "/var/www/taskboard/releases/$rel" -type f -exec chmod 644 {} +

old_app=""
old_web=""
if [ -L /opt/taskboard/current ]; then old_app="$(readlink /opt/taskboard/current)"; fi
if [ -L /var/www/taskboard/current ]; then old_web="$(readlink /var/www/taskboard/current)"; fi

ln -sfn "/opt/taskboard/releases/$rel" /opt/taskboard/current
ln -sfn "/var/www/taskboard/releases/$rel" /var/www/taskboard/current
systemctl restart taskboard

if wait_up; then
  # 起動を確かめてから、前の版を「1つ前」として覚える（壊れた版を覚えないように）
  if [ -n "$old_app" ]; then basename "$old_app" > /opt/taskboard/previous; fi
  echo "RESULT_UP"
  exit 0
fi

show_log
if [ -n "$old_web" ]; then ln -sfn "$old_web" /var/www/taskboard/current; fi
if [ -n "$old_app" ]; then
  ln -sfn "$old_app" /opt/taskboard/current
  systemctl restart taskboard
  if wait_up; then echo "RESULT_REVERTED"; else echo "RESULT_REVERT_FAILED"; fi
else
  # 初回で前の版がない：API を止め、画面は仮のページに戻した状態にする
  systemctl stop taskboard
  echo "RESULT_STOPPED"
fi
exit 1
SWITCH

# 1つ前の版に戻す
read -r -d '' remote_rollback <<'ROLLBACK' || true
prev="$(cat /opt/taskboard/previous 2>/dev/null || true)"
if [ -z "$prev" ] || [ ! -f "/opt/taskboard/releases/$prev/app.jar" ]; then
  echo "RESULT_NO_PREVIOUS"
  exit 1
fi
cur="$(basename "$(readlink /opt/taskboard/current)")"
ln -sfn "/opt/taskboard/releases/$prev" /opt/taskboard/current
ln -sfn "/var/www/taskboard/releases/$prev" /var/www/taskboard/current
systemctl restart taskboard
if wait_up; then
  echo "$cur" > /opt/taskboard/previous
  echo "RESULT_UP $cur -> $prev"
  exit 0
fi
show_log
echo "RESULT_NG"
exit 1
ROLLBACK

# サーバーで手順を動かし、結果の行（RESULT_...）を返す。SSH の失敗（255）は別に扱う
run_remote() {
  local script="$1"
  shift
  local out rc
  set +e
  out="$(remote "sudo bash -s -- $*" <<< "${remote_common}"$'\n'"${script}")"
  rc=$?
  set -e
  # 記録の行は画面へ（標準エラー）。結果の行だけを呼び出し元に返す
  echo "$out" | grep -v '^RESULT_' >&2 || true
  if [ "$rc" -eq 255 ]; then
    echo "RESULT_SSH_LOST"
  else
    echo "$out" | grep '^RESULT_' | tail -n 1 || true
  fi
}

cd "$repo"

# ---------------------------------------------------------------- 1つ前の版に戻す
if [ "$mode" = "--rollback" ]; then
  result="$(run_remote "$remote_rollback")"
  case "$result" in
    RESULT_UP*) ok "1つ前の版に戻した（${result#RESULT_UP }）" ;;
    RESULT_NO_PREVIOUS) ng "戻す先の版がない（初回）。止めるときは：sudo systemctl stop taskboard" ;;
    RESULT_SSH_LOST) ng "SSH の接続が切れた（サーバーの状態は、つなぎ直して確かめる）" ;;
    *) ng "戻した版も起動しなかった" ;;
  esac
  exit 0
fi
[ "$mode" = "deploy" ] || ng "使えるのは、IP だけ（送る）か、IP と --rollback（戻す）だけ"

# ---------------------------------------------------------------- 1. 組み立てる前の確認
[ -z "$(git status --porcelain -- backend frontend)" ] \
  || ng "backend・frontend に、コミットしていない変更がある（どの版を送ったか分からなくなるため止める）"
[ -f "$yml" ] || ng "$yml がない（見本の .example を写して作る）"
git check-ignore -q "$yml" || ng "$yml が Git の無視の対象になっていない（GitHub に上がってしまう）"
grep -E '^\s*password: \$\{TASKBOARD_DB_PASSWORD\}\s*$' "$yml" > /dev/null \
  || ng "$yml の password は、\${TASKBOARD_DB_PASSWORD} の参照だけにする（値を書かない）"
if grep '<RDSのホスト名>' "$yml" > /dev/null; then ng "$yml の <RDSのホスト名> が置き換わっていない"; fi
[ -n "${JAVA_HOME:-}" ] || ng "JAVA_HOME（Java 25）を指定してください"
command -v npm > /dev/null || ng "npm（Node 22）が見つからない"
remote true < /dev/null || ng "EC2 に SSH でつながらない（IP・指紋の記録・EC2 が動いているかを確認）"
release="$(git rev-parse --short HEAD)-$(date +%Y%m%d%H%M%S)"
ok "確認が済んだ。送る版：${release}"

# ---------------------------------------------------------------- 2. 組み立てる
(cd backend && ./gradlew --no-daemon -q clean bootJar)
jar="$(ls backend/build/libs/*.jar | grep -v -- '-plain\.jar$' | head -n 1)"
[ -f "$jar" ] || ng "jar ができていない"
unzip -Z1 "$jar" | grep -x 'BOOT-INF/classes/application-production.yml' > /dev/null \
  || ng "jar に application-production.yml が入っていない"
ok "API を組み立てた（application-production.yml 入り）"

(cd frontend && npm ci --no-audit --no-fund --loglevel=error && npm run build --silent)
[ -f frontend/dist/index.html ] || ng "画面のファイルができていない"
ok "画面を組み立てた"

# ---------------------------------------------------------------- 3. 送る（サーバーに一時ファイルを作らず、そのまま書き込む）
remote "sudo install -d -m 755 /opt/taskboard/releases/${release} /var/www/taskboard/releases/${release}" < /dev/null
remote "sudo tee /opt/taskboard/releases/${release}/app.jar > /dev/null" < "$jar"
COPYFILE_DISABLE=1 tar --no-xattrs -C frontend/dist -czf - . \
  | remote "sudo tar -xzf - --no-same-owner --warning=no-unknown-keyword -C /var/www/taskboard/releases/${release}"
ok "サーバーに送った"

# ---------------------------------------------------------------- 4. 切り替えて起動し、UP になるまで待つ
result="$(run_remote "$remote_switch" "$release")"
case "$result" in
  RESULT_UP) ok "API が起動した（/actuator/health が UP）。版：${release}" ;;
  RESULT_REVERTED) ng "新しい版が起動しなかったので、前の版に自動で戻した" ;;
  RESULT_STOPPED) ng "初回の版が起動しなかったので、API を止め、画面を元に戻した" ;;
  RESULT_SSH_LOST) ng "SSH の接続が切れた（サーバーの状態は、つなぎ直して確かめる）" ;;
  *) ng "新しい版が起動せず、前の版に戻すのにも失敗した。サーバーの状態を確かめる" ;;
esac

# ---------------------------------------------------------------- 5. Nginx 越しの確認
code="$(remote "curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1/api/boards" < /dev/null)"
[ "$code" = "200" ] && ok "Nginx 越しの /api/boards：HTTP ${code}" || ng "Nginx 越しの /api/boards：HTTP ${code}"
echo "完了：http://${ip}/ を開いて確かめてください"
