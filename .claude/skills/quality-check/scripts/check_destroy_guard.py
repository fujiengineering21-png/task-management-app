# 品質チェック 10：消さないための点検（読むだけ）。
#
# - 10-1 削除の保護、10-2 最後のスナップショット、10-3 Terraform の外のバックアップ、を調べる。
# - コード（infra/terraform/*.tf）と、AWS の実際（describe- と list- の問い合わせだけ）の両方を見る。
# - tfstate は、資源の種類と ID だけを読む（パスワードなどの値は読まない・出さない）。
# - エラーの文に入るアカウント番号（12桁）は伏せる。
# - リポジトリの直下で実行する：python3 -I .claude/skills/quality-check/scripts/check_destroy_guard.py
import glob, json, re, subprocess
AWS = '/opt/homebrew/bin/aws'
OPT = ['--region', 'ap-northeast-1', '--output', 'json']
def hide(s):
    return re.sub(r'\d{12}', '************', s)
def aws(*args):
    p = subprocess.run([AWS, *args, *OPT], capture_output=True, text=True)
    if p.returncode != 0:
        last = (p.stderr.strip().splitlines() or [''])[-1]
        print('★問い合わせられなかった:', args[0], args[1], hide(last)[:200])
        return None
    return json.loads(p.stdout)

tf = {p: open(p, encoding='utf-8').read() for p in sorted(glob.glob('infra/terraform/*.tf'))}
def code(key):
    hits = [f'{p}:{i}  {line.strip()}' for p, t in tf.items()
            for i, line in enumerate(t.splitlines(), 1) if re.search(key, line)]
    print(f'  {key}:', '★書いていない' if not hits else '')
    for h in hits:
        print('    ', h)

# tfstate に入っている資源（Terraform が消す物）の種類と ID だけを集める
managed_types, managed_ids = {}, set()
for path in glob.glob('infra/terraform/terraform.tfstate'):
    for r in json.load(open(path)).get('resources', []):
        if r.get('mode') != 'managed':
            continue
        managed_types[r['type']] = managed_types.get(r['type'], 0) + len(r.get('instances', []))
        for i in r.get('instances', []):
            for k in ('id', 'arn', 'db_snapshot_identifier', 'name'):
                v = (i.get('attributes') or {}).get(k)
                if isinstance(v, str):
                    managed_ids.add(v)
print('tfstate の資源の数:', sum(managed_types.values()), '（0 なら、今 Terraform が作った物はない）')

print('--- 10-1 削除の保護（コード）')
code(r'\bdeletion_protection\b')
code(r'\bprevent_destroy\b')
print('--- 10-2 最後のスナップショット・自動バックアップ（コード）')
code(r'\bskip_final_snapshot\b')
code(r'\bfinal_snapshot_identifier\b')
code(r'\bdelete_automated_backups\b')
code(r'\bbackup_retention_period\b')

print('--- 10-1・10-2 AWS の実際の RDS')
d = aws('rds', 'describe-db-instances')
if d is not None:
    if not d['DBInstances']:
        print('  RDS なし（この地域）')
    for db in d['DBInstances']:
        print('  ', db['DBInstanceIdentifier'], '状態', db['DBInstanceStatus'],
              '削除の保護', db['DeletionProtection'],
              '自動バックアップの日数', db['BackupRetentionPeriod'])

print('--- 10-3 Terraform の外にあるバックアップ（destroy で消えない物）')
s = aws('rds', 'describe-db-snapshots', '--snapshot-type', 'manual')
if s is not None:
    print('  手で取った RDS のスナップショット:', len(s['DBSnapshots']), '個')
    for x in s['DBSnapshots']:
        inside = x['DBSnapshotIdentifier'] in managed_ids or x['DBSnapshotArn'] in managed_ids
        print('    ', x['DBSnapshotIdentifier'], x['Status'], x.get('SnapshotCreateTime', '-'),
              '★Terraform の中（destroy で消える）' if inside else 'Terraform の外')
a = aws('rds', 'describe-db-instance-automated-backups')
if a is not None:
    print('  RDS を消したあとも残す自動バックアップ:', len(a['DBInstanceAutomatedBackups']), '個')
v = aws('backup', 'list-backup-vaults')
if v is not None:
    print('  AWS Backup の保管庫:', len(v['BackupVaultList']), '個')
    for x in v['BackupVaultList']:
        inside = x['BackupVaultName'] in managed_ids or x['BackupVaultArn'] in managed_ids
        print('    ', x['BackupVaultName'], 'バックアップの数', x.get('NumberOfRecoveryPoints'),
              '★Terraform の中（destroy で消える）' if inside else 'Terraform の外')
b = aws('backup', 'list-backup-plans')
if b is not None:
    print('  AWS Backup の計画:', len(b['BackupPlansList']), '個')
print('  Terraform が持つバックアップの資源:',
      {k: n for k, n in managed_types.items() if 'snapshot' in k or k.startswith('aws_backup')} or 'なし')
