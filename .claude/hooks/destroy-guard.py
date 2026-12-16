# 柵（2枚目）：AWS のデータを消すおそれのあるコマンドに、毎回ユーザーの確認を出す。
#
# Claude Code が Bash を動かす前に、コマンドの全文を受け取って調べる（PreToolUse フック）。
# settings.json の ask（1枚目）は、コマンドの書き方が変わると当たらない
# （python3 の中・bash -c・フルパスなど）。ここでは全文の文字を見るので、包んだ形でも当たる。
#
# 当たったら「ask」を返す → 画面に確認が出る。当たらなければ何も返さない（ふつうの流れ）。
# 止めるのではなく確認を出すだけ。読むだけの命令（plan -destroy や、これらの名前を探す grep）
# でも確認が出ることがある。
import json
import re
import sys

PATTERNS = [
    # Terraform：destroy と、apply（保存した計画が「消す」中身のことがあるので、apply は全部）
    (r'terraform\b[\s\S]*?\bdestroy\b', 'terraform の destroy（消す）'),
    (r'terraform\b[\s\S]*?\bapply\b', 'terraform の apply（保存した計画が消す中身のことがある）'),
    # RDS とスナップショット・バックアップを消す AWS のコマンド（boto3 の書き方も）
    (r'delete[-_]db[-_](instance|snapshot|cluster)', 'RDS かそのスナップショット・自動バックアップを消す'),
    (r'delete[-_]snapshot', 'スナップショットを消す'),
    (r'delete[-_]recovery[-_]point', 'AWS Backup のバックアップを消す'),
    (r'delete[-_]backup[-_](vault|plan)', 'AWS Backup の保管庫か計画を消す'),
    (r'no[-_]deletion[-_]protection', 'RDS の削除の保護を外す'),
]


def main() -> None:
    raw = sys.stdin.read()
    try:
        command = json.loads(raw).get('tool_input', {}).get('command', '')
    except (ValueError, AttributeError):
        command = raw  # 読み取れないときは、受け取った文字の全部を調べる（安全側）
    if not isinstance(command, str):
        command = raw
    found = [why for rx, why in PATTERNS if re.search(rx, command, re.IGNORECASE)]
    if not found:
        return
    reason = ('AWS のデータを消すおそれがあるので、毎回確かめます（CLAUDE.md ルール9）：'
              + '／'.join(dict.fromkeys(found)))
    print(json.dumps({'hookSpecificOutput': {
        'hookEventName': 'PreToolUse',
        'permissionDecision': 'ask',
        'permissionDecisionReason': reason,
    }}, ensure_ascii=False))


if __name__ == '__main__':
    main()
