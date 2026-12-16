# 品質チェック 8-2：パスワードや IP が、今のファイルと Git の履歴に入っていないかを探す。
#
# - 何も書き換えない。見つけた値は伏せ字で出す（最初の2文字と長さ。IP は最初の数字だけ）。
# - Git の履歴は、すべてのブランチと、コミットの説明文も含める。
# - Git は Python の中から呼ぶ（出力を縮めるツール RTK を通さないため）。
# - リポジトリの直下で実行する：python3 -I .claude/skills/quality-check/scripts/check_secrets.py
import re, subprocess
def run(*a):
    return subprocess.run(a, capture_output=True, text=True, errors='replace').stdout
OK_IP = re.compile(r'^(127\.0\.0\.1|0\.0\.0\.0|192\.0\.2\.\d+|198\.51\.100\.\d+|203\.0\.113\.\d+)$')
KINDS = [
    ('AWSの鍵', re.compile(r'\b(?:AKIA|ASIA)[0-9A-Z]{16}\b')),
    ('秘密鍵', re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----')),
    ('パスワードの値', re.compile(
        r'(?i)(?:password|passwd|secret|token)["\']?\s*[:=]\s*["\']?'
        r'(?![$<"\'\s]|$)([^\s"\',;)]{4,})')),
    ('アカウント番号', re.compile(r'(?<![\d.])(\d{12})(?![\d.])')),
    ('RDSの住所', re.compile(r'([a-z0-9.-]+\.rds\.amazonaws\.com)')),
    ('EC2の住所', re.compile(r'(ec2-[\d-]+\.[a-z0-9.-]*compute\.amazonaws\.com)')),
    ('EC2の番号', re.compile(r'\b(i-[0-9a-f]{17})\b')),
    ('IP', re.compile(r'(?<![\d.])((?:\d{1,3}\.){3}\d{1,3})(?![\d.])')),
]
NOISY = ('package-lock.json', '.terraform.lock.hcl')
LIMIT = 40

def scan(text):
    for kind, rx in KINDS:
        for m in rx.finditer(text):
            v = m.group(m.lastindex) if m.lastindex else m.group(0)
            if kind == 'IP' and OK_IP.match(v):
                continue
            yield kind, v

def mask(kind, v):
    if kind == 'IP':
        return v.split('.')[0] + '.x.x.x'
    return v[:2] + '***（' + str(len(v)) + '文字）'

def report(title, hits):
    print(f'--- {title}: {len(hits)} 件')
    for h in hits[:LIMIT]:
        print('  ', *h)
    if len(hits) > LIMIT:
        print(f'   （ほか {len(hits) - LIMIT} 件は省略。種類で絞って見直す）')

files = [f for f in (run('git', 'ls-files', '-z')
                     + run('git', 'ls-files', '--others', '--exclude-standard', '-z')).split('\0') if f]
hits = []
for f in files:
    if f.endswith(NOISY):
        continue
    try:
        data = open(f, 'rb').read()
    except OSError:
        continue
    if b'\0' in data[:8000]:
        continue
    for n, line in enumerate(data.decode('utf-8', 'replace').splitlines(), 1):
        for kind, v in scan(line):
            hits.append((kind, f'{f}:{n}', mask(kind, v)))
report('今のファイル', hits)

log = run('git', 'log', '-p', '--all', '--no-color', '--no-ext-diff',
          '--format=@@commit %h%n%B')
seen, hits, pushed = set(), [], {}
commit = file = None
for line in log.splitlines():
    if line.startswith('@@commit '):
        commit, file = line.split()[1], '（コミットの説明）'
        continue
    if line.startswith('diff --git '):
        file = None
        continue
    if file is None and line.startswith('+++ '):
        file = line[6:] if line.startswith('+++ b/') else line[4:]
        continue
    if file == '（コミットの説明）':
        text = line
    elif file and line.startswith('+'):
        text = line[1:]
    else:
        continue
    if file.endswith(NOISY):
        continue
    for kind, v in scan(text):
        if (kind, v, file) in seen:
            continue
        seen.add((kind, v, file))
        if commit not in pushed:
            sent = run('git', 'branch', '-r', '--contains', commit).strip()
            pushed[commit] = 'GitHub に送り済み' if sent else 'まだ送っていない'
        hits.append((kind, file, commit, pushed[commit], mask(kind, v)))
report('Git の履歴（すべてのブランチ・コミットの説明を含む）', hits)
