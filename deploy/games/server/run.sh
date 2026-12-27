#!/bin/bash
# 在服务器上（重新）启动。只听内网 10.1.0.2:13331，外面要经过 nginx。
set -euo pipefail
D=/home/ubuntu/pippali-games DB=$D/data/runs.sqlite IMAGE=node:22-bookworm-slim
# 没有账户时应用是免登录的，绝不能这样放到公网上
test -f $DB && [ "$(python3 -c "import sqlite3;print(sqlite3.connect('$DB').execute('select count(*) from members').fetchone()[0])")" -gt 0 ] || { echo "数据库里还没有账户，不启动"; exit 1; }
python3 -c "import sqlite3,time;sqlite3.connect('$DB').backup(sqlite3.connect('$D/backup/'+time.strftime('%Y%m%d-%H%M%S')+'.sqlite'))"
sudo docker rm -f pippali-games >/dev/null 2>&1 || true
sudo docker run -d --name pippali-games --restart unless-stopped --user "$(id -u):$(id -g)" --read-only --tmpfs /tmp --memory 384m \
  --cap-drop ALL --security-opt no-new-privileges --log-opt max-size=5m --log-opt max-file=2 \
  -e NODE_ENV=production -e NODE_OPTIONS=--disable-warning=ExperimentalWarning -e NEXT_TELEMETRY_DISABLED=1 -e HOSTNAME=0.0.0.0 -e PORT=3000 -e PIPPALI_DATA_DIR=/data -e PIPPALI_URL=https://games.al2p.xyz \
  -v $D/app:/app:ro -v $D/data:/data -w /app -p 10.1.0.2:13331:3000 $IMAGE node server.js >/dev/null
for i in $(seq 1 20); do
  sleep 1
  [ "$(curl -s -o /dev/null -w '%{http_code}' http://10.1.0.2:13331/games)" = 200 ] && { echo "起来了"; exit 0; }
done
sudo docker logs --tail 30 pippali-games; exit 1
