# 品質チェック 9-1：資料に書かれたファイルの名前とリンクが、本当にあるかを確かめる。
#
# - 何も書き換えない。ファイル名と行の番号、書かれていた名前だけを出す。
# - 見る資料：README.md・CLAUDE.md・docs/ の中の .md（Git に入っているもの）。
# - サーバーの中の場所（/opt/・/etc/・/var/・/usr/）は、infra/ のファイルに
#   同じ場所が書かれているかで確かめる。
# - 見つからなくても★を付けないもの（数はまとめに出す）：
#   例の名前（〇〇 など）、ブランチ名の書き方（feature/ など）、
#   .gitignore で Git の対象外のもの（作られる出力など）、
#   場所を省いて書いたもので、リポジトリの中に同じ名前のファイルが本当にあるもの。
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

# .gitignore が置いてあるフォルダ（frontend/ など）。
# 資料は「dist/」のように、そのフォルダの中の名前を場所なしで書くことがある
IGNORE_DIRS = sorted(os.path.dirname(t) for t in tracked
                     if os.path.basename(t) == '.gitignore' and os.path.dirname(t))

# リポジトリの中に本当にあるファイル（Git の対象外も含む）。大きいフォルダは見ない
SKIP_WALK = {'.git', 'node_modules', '.terraform', 'build', 'dist', '.gradle', 'coverage'}
on_disk = set()
for root, dirs, names in os.walk('.'):
    dirs[:] = [d for d in dirs if d not in SKIP_WALK]
    for n in names:
        on_disk.add(os.path.normpath(os.path.join(root, n)))
all_files = tracked | on_disk

def is_ignored(path):
    return subprocess.run(['git', 'check-ignore', '-q', '--no-index', path]).returncode == 0

def ignored_somewhere(p):
    return any(is_ignored(c) for c in [p] + [d + '/' + p for d in IGNORE_DIRS])

def same_name_file(c):
    name = c.rstrip('/')
    return sorted(f for f in all_files if f == name or f.endswith('/' + name))

docs = ['README.md', 'CLAUDE.md'] + sorted(
    t for t in tracked if t.startswith('docs/') and t.endswith('.md'))
CODE = re.compile(r'`([^`\s]+)`')
LINK = re.compile(r'\]\(([^)\s]+)\)')
LOOKS_LIKE_PATH = re.compile(
    r'(^|/)[^/]+\.(tf|sh|ya?ml|conf|service|md|example|json|ts|tsx|java|sql'
    r'|properties|gradle|hcl|py|js|css|html)$|/$')
SERVER = re.compile(r'^/(opt|etc|var|usr)/')
EXAMPLE = re.compile(r'[〇○◯]')
BRANCH = re.compile(r'^(feature|fix|bugfix|hotfix|release)/')

infra_text = ''
for t in sorted(tracked):
    if t.startswith('infra/') and not t.endswith('.hcl'):
        infra_text += open(t, encoding='utf-8', errors='replace').read()

ok = missing = local_only = server_missing = 0
skipped = {'例の名前': 0, 'ブランチ名': 0, 'Git の対象外': 0, '場所を省いた名前（同じ名前のファイルあり）': 0}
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
            if EXAMPLE.search(c):
                skipped['例の名前'] += 1
                continue
            if BRANCH.match(c):
                skipped['ブランチ名'] += 1
                continue
            if ignored_somewhere(p) or ignored_somewhere(c):
                skipped['Git の対象外'] += 1
                continue
            if same_name_file(c):
                skipped['場所を省いた名前（同じ名前のファイルあり）'] += 1
                continue
            missing += 1
            print('★見つからない', f'{d}:{n}', c)

print('--- まとめ')
print('見た資料:', len(docs), '個')
print('あった:', ok, ' 手元だけ:', local_only,
      ' ★見つからない:', missing, ' ★サーバーの場所が infra/ にない:', server_missing)
print('★を付けなかったもの:', '、'.join(f'{k} {v}' for k, v in skipped.items()))
