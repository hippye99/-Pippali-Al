#!/usr/bin/env python3
"""certbot 验证钩子：把验证值写进阿里云已有的 TXT 记录 _acme-challenge.games.al2p.xyz，等两台域名服务器都生效。
只改这一条记录，不新增、不删除。密钥和小麦饭搭子共用 /root/maicai-cert/aliyun.json，运行时只读挂进来。  python3 dns_hook.py check = 只检查密钥能不能用"""
import base64, hashlib, hmac, json, os, subprocess, sys, time, urllib.error, urllib.parse, urllib.request, uuid

DOMAIN, RR = 'al2p.xyz', '_acme-challenge.games'
KEY = json.load(open(os.environ.get('ALIYUN_KEY', '/root/maicai-cert/aliyun.json')))
q = lambda s: urllib.parse.quote(str(s), safe='~')

def call(action, **params):
    p = dict(params, Action=action, Format='JSON', Version='2015-01-09', AccessKeyId=KEY['id'], SignatureMethod='HMAC-SHA1',
             SignatureVersion='1.0', SignatureNonce=uuid.uuid4().hex, Timestamp=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()))
    s = '&'.join(f'{q(k)}={q(p[k])}' for k in sorted(p))
    p['Signature'] = base64.b64encode(hmac.new((KEY['secret'] + '&').encode(), f'POST&{q("/")}&{q(s)}'.encode(), hashlib.sha1).digest()).decode()
    try:
        with urllib.request.urlopen('https://alidns.aliyuncs.com/', urllib.parse.urlencode(p).encode(), timeout=20) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        d = json.loads(e.read() or b'{}')
        sys.exit(f"阿里云拒绝了 {action}：{d.get('Code')}")

def record():
    rs = call('DescribeDomainRecords', DomainName=DOMAIN, RRKeyWord=RR, Type='TXT')['DomainRecords']['Record']
    rs = [r for r in rs if r['RR'] == RR and r['Type'] == 'TXT']
    if len(rs) != 1:
        sys.exit(f'{RR} 的 TXT 记录应该正好 1 条，现在有 {len(rs)} 条')
    return rs[0]

def main():
    r = record()
    if sys.argv[1:] == ['check']:
        return print('密钥可用，找到了要改的那条 TXT 记录')
    value = os.environ['CERTBOT_VALIDATION']
    if os.environ['CERTBOT_DOMAIN'] != 'games.al2p.xyz':
        sys.exit('只处理 games.al2p.xyz')
    if r['Value'] != value:
        call('UpdateDomainRecord', RecordId=r['RecordId'], RR=RR, Type='TXT', Value=value)
    for _ in range(100):
        time.sleep(3)
        if all(value in subprocess.run(['nslookup', '-type=TXT', f'{RR}.{DOMAIN}', ns], capture_output=True, text=True).stdout
               for ns in ('dns27.hichina.com', 'dns28.hichina.com')):
            return time.sleep(10)
    sys.exit('等了 5 分钟，解析还没生效')

main()
