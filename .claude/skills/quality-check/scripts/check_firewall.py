# 品質チェック 7-2：AWS のファイアウォールの実際の設定を見る（読むだけ）。
#
# - AWS には describe- の問い合わせだけをする。何も作らない・変えない。
# - 自分の IP は表示しない。terraform.tfvars の値と同じかを「一致／不一致」で出すだけ。
# - エラーの文に入るアカウント番号（12桁）も伏せる。
# - リポジトリの直下で実行する：python3 -I .claude/skills/quality-check/scripts/check_firewall.py
import json, re, subprocess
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

my = None
try:
    m = re.search(r'^\s*my_ip_cidr\s*=\s*"([^"]+)"',
                  open('infra/terraform/terraform.tfvars').read(), re.M)
    my = m.group(1) if m else None
except FileNotFoundError:
    pass
print('tfvars の自分の IP:', '読めた（表示しない）' if my else '★読めなかった')

def who(cidr):
    if cidr in ('0.0.0.0/0', '::/0'):
        return '★全世界'
    if cidr == my:
        return '自分の IP（tfvars と一致）'
    return '★別の IP /' + cidr.split('/')[-1] + '（tfvars と不一致）'

print('--- ファイアウォール（taskboard-*）')
names = {}
d = aws('ec2', 'describe-security-groups',
        '--filters', 'Name=group-name,Values=taskboard-*')
if d is not None:
    names = {g['GroupId']: g['GroupName'] for g in d['SecurityGroups']}
    print('見つかった数:', len(names))
    for g in d['SecurityGroups']:
        for way, key in (('入', 'IpPermissions'), ('出', 'IpPermissionsEgress')):
            for p in g[key]:
                proto = p['IpProtocol']
                port = 'すべて' if proto == '-1' else f"{p.get('FromPort')}-{p.get('ToPort')}"
                head = f"{g['GroupName']}  {way}  {proto}  {port}  "
                for r in p.get('IpRanges', []):
                    print(head + who(r['CidrIp']))
                for r in p.get('Ipv6Ranges', []):
                    print(head + 'IPv6 ' + who(r['CidrIpv6']))
                for r in p.get('UserIdGroupPairs', []):
                    print(head + 'ファイアウォールの指定: ' + names.get(r.get('GroupId'), '★taskboard- 以外'))
                for r in p.get('PrefixListIds', []):
                    print(head + '★プレフィックスリスト')

print('--- EC2 に付いているファイアウォール')
d = aws('ec2', 'describe-instances', '--filters',
        'Name=instance-state-name,Values=pending,running,stopping,stopped')
if d is not None:
    for res in d['Reservations']:
        for i in res['Instances']:
            tag = {t['Key']: t['Value'] for t in i.get('Tags', [])}.get('Name', '（名札なし）')
            sgs = [names.get(s['GroupId'], '★' + s['GroupName']) for s in i['SecurityGroups']]
            print(tag, i['State']['Name'], sgs)

print('--- RDS')
d = aws('rds', 'describe-db-instances', '--db-instance-identifier', 'taskboard-db')
if d is not None:
    db = d['DBInstances'][0]
    sgs = [names.get(s['VpcSecurityGroupId'], '★taskboard- 以外')
           for s in db['VpcSecurityGroups']]
    print('状態', db['DBInstanceStatus'],
          '外から直接つながる', db['PubliclyAccessible'],
          '暗号化', db['StorageEncrypted'], 'ファイアウォール', sgs)
