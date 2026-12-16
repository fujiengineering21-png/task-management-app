# 品質チェック 8-3：Terraform の記録（tfstate）に、パスワードが残っていないかを確かめる。
#
# - 何も書き換えない。中身は出さず、「値あり」と長さだけを出す。
# - パスワードは ephemeral と value_wo で作っているので、欄が空なら正しい。
# - リポジトリの直下で実行する：python3 -I .claude/skills/quality-check/scripts/check_tfstate.py
import glob, json
KEYS = ('password', 'master_user_password', 'value', 'insecure_value', 'value_wo', 'result')
paths = sorted(glob.glob('infra/terraform/*.tfstate') + glob.glob('infra/terraform/*.tfstate.backup'))
if not paths:
    print('tfstate がない（確かめられなかった）')
for path in paths:
    s = json.load(open(path))
    found = 0
    for r in s.get('resources', []):
        if r.get('mode') != 'managed':
            continue
        for i in r.get('instances', []):
            a = i.get('attributes') or {}
            for k in KEYS:
                if a.get(k) not in (None, ''):
                    found += 1
                    print('★値あり', path, r['type'], r['name'], k, '長さ', len(str(a[k])))
    print('見終わった', path, '値ありの数', found)
