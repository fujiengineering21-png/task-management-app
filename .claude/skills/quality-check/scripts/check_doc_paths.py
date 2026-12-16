# 品質チェック 9-1：資料に書かれたファイルの名前とリンクが、本当にあるかを確かめる。
#
# - 何も書き換えない。ファイル名と行の番号、書かれていた名前だけを出す。
# - 見る資料：README.md・CLAUDE.md・docs/ の中の .md（Git に入っているもの）。
# - サーバーの中の場所（/opt/・/etc/・/var/・/usr/）は、infra/ のファイルに
#   同じ場所が書かれているかで確かめる。
# - Git は Python の中から呼ぶ（出力を縮めるツール RTK を通さないため）。
# - リポジトリの直下で実行する：python3 -I .claude/skills/quality-check/scripts/check_doc_paths.py
import os, re, subprocess
from urllib.parse import unquote

# -z：ファイル名を \0 で区切る。日本語の名前も記号の形にならず、そのまま出る
tracked = set(f for f in subprocess.run(['git', 'ls-files', '-z'], capture_output=True,
                                        text=True).stdout.split('\0') if f)
tracked_dirs = set()
for t in tracked:
    parts = t.split('/')
    for i in range(1, len(parts)):
        tracked_dirs.add('/'.join(parts[:i]))

docs = ['README.md', 'CLAUDE.md'] + sorted(
    t for t in tracked if t.startswith('docs/') and t.endswith('.md'))
CODE = re.compile(r'`([^`\s]+)`')
LINK = re.compile(r'\]\(([^)\s]+)\)')
LOOKS_LIKE_PATH = re.compile(
    r'(^|/)[^/]+\.(tf|sh|ya?ml|conf|service|md|example|json|ts|tsx|java|sql'
    r'|properties|gradle|hcl|py|js|css|html)$|/$')
SERVER = re.compile(r'^/(opt|etc|var|usr)/')

infra_text = ''
for t in sorted(tracked):
    if t.startswith('infra/') and not t.endswith('.hcl'):
        infra_text += open(t, encoding='utf-8', errors='replace').read()

ok = missing = local_only = server_missing = 0
for d in docs:
    if not os.path.exists(d):
        continue
    for n, line in enumerate(open(d, encoding='utf-8').read().splitlines(), 1):
        cands = [(c, 'root') for c in CODE.findall(line)]
        for c in LINK.findall(line):
            if '://' in c or c.startswith(('#', 'mailto:')):
                continue
            cands.append((unquote(c.split('#')[0]), 'rel'))
        for c, base in cands:
            if not c or '<' in c or '*' in c or '$' in c:
                continue
            if SERVER.match(c):
                if c.rstrip('/') in infra_text:
                    ok += 1
                else:
                    server_missing += 1
                    print('★サーバーの場所が infra/ に書かれていない', f'{d}:{n}', c)
                continue
            if c.startswith(('/', '~')):
                continue
            if not LOOKS_LIKE_PATH.search(c):
                continue
            if base == 'rel':
                p = os.path.normpath(os.path.join(os.path.dirname(d), c))
            else:
                p = c.rstrip('/')
            if p in tracked or p in tracked_dirs:
                ok += 1
                continue
            if '/' not in c and any(t == c or t.endswith('/' + c) for t in tracked):
                ok += 1
                continue
            if os.path.exists(p):
                local_only += 1
                print('手元だけ（Git にない）', f'{d}:{n}', c)
                continue
            missing += 1
            print('★見つからない', f'{d}:{n}', c)

print('--- まとめ')
print('見た資料:', len(docs), '個')
print('あった:', ok, ' 手元だけ:', local_only,
      ' ★見つからない:', missing, ' ★サーバーの場所が infra/ にない:', server_missing)
