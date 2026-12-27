#!/bin/bash
# 把全民制作人（/games）打包传到服务器并重启。改完代码再跑一次就是更新，线上数据不动。
# 服务器地址写在同目录的 server.env 里（HOST=用户@地址），不进仓库。
set -euo pipefail
cd "$(dirname "$0")"; . ./server.env
DIR=/home/ubuntu/pippali-games T=$(mktemp -d)
trap 'rm -r "$T"' EXIT
# 在临时目录里打包：不影响正在跑的预览，也不会把本机数据带进去
rsync -a --exclude .next --exclude tests --exclude node_modules ../../web/ "$T/web/"
cp -Rc ../../web/node_modules "$T/web/node_modules" 2>/dev/null || cp -R ../../web/node_modules "$T/web/node_modules"
echo 'export default { output: "standalone", outputFileTracingRoot: import.meta.dirname, images: { unoptimized: true }, poweredByHeader: false };' > "$T/web/next.config.mjs"
(cd "$T/web" && NEXT_TELEMETRY_DISABLED=1 npm run build > "$T/build.log" 2>&1) || { tail -40 "$T/build.log"; exit 1; }
O=$T/web/.next/standalone
cp -R "$T/web/.next/static" "$O/.next/static"; cp -R "$T/web/public" "$O/public"; cp -R "$T/web/scripts" "$O/scripts"
if find "$O" \( -name '*.sqlite*' -o -name '.vault-key' -o -name '*.env' -o -name '.env*' \) -not -path '*/node_modules/*' | grep .; then echo "包里混进了数据或密钥，停下"; exit 1; fi
ssh "$HOST" "mkdir -p $DIR/app $DIR/backup && mkdir -p -m 700 $DIR/data"
rsync -az --delete "$O/" "$HOST:$DIR/app/"
rsync -az server/ "$HOST:$DIR/"
[ "${1:-}" = --no-start ] || ssh "$HOST" "bash $DIR/run.sh"
