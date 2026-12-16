# 品質チェック 1章：サーバーの点検（./gradlew check）の、テストの件数とカバレッジを数える。
#
# - 何も書き換えない。backend/build の結果のファイルを読むだけ。
# - リポジトリの直下で実行する：python3 -I .claude/skills/quality-check/scripts/count_backend_results.py
import csv, glob, xml.etree.ElementTree as ET
tests = failed = skipped = 0
for path in sorted(glob.glob('backend/build/test-results/test/*.xml')):
    root = ET.parse(path).getroot()
    tests += int(root.get('tests'))
    failed += int(root.get('failures')) + int(root.get('errors'))
    skipped += int(root.get('skipped'))
print('テスト', tests, '失敗', failed, '飛ばした', skipped)
rows = list(csv.DictReader(open('backend/build/reports/jacoco/test/jacocoTestReport.csv')))
for kind in ('LINE', 'BRANCH'):
    covered = sum(int(r[kind + '_COVERED']) for r in rows)
    missed = sum(int(r[kind + '_MISSED']) for r in rows)
    print(kind, covered, '/', covered + missed)
