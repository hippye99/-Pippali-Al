#!/bin/bash
# games.al2p.xyz 的证书续期。pippali-games-cert.timer 每天跑一次，剩 30 天以上就什么都不做。
#   renew.sh --dry-run  走一遍完整流程但不换证书
set -euo pipefail
H=/root/pippali-games-cert; L=/home/ubuntu/pippali-games/letsencrypt; N=/root/nginx-ssl; D=games.al2p.xyz
docker run --rm -v $L:/etc/letsencrypt -v $H:/hooks:ro -v /root/maicai-cert/aliyun.json:/key.json:ro -e ALIYUN_KEY=/key.json \
  certbot/certbot:v5.8.0 certonly --manual --preferred-challenges dns \
  --manual-auth-hook 'python3 /hooks/dns_hook.py' --cert-name $D -d $D --non-interactive --keep-until-expiring "$@"
[ "${1:-}" = --dry-run ] && exit 0
cmp -s $L/live/$D/fullchain.pem $N/$D.crt && { echo 证书没变; exit 0; }
cp -p $N/$D.crt $H/old.crt; cp -p $N/$D.key $H/old.key
install -m 600 $L/live/$D/privkey.pem $N/$D.key
install -m 644 $L/live/$D/fullchain.pem $N/$D.crt
if docker exec nginx-proxy nginx -t; then docker exec nginx-proxy nginx -s reload; echo 换上新证书了
else cp -p $H/old.crt $N/$D.crt; cp -p $H/old.key $N/$D.key; echo 新证书有问题，已还原; exit 1; fi
