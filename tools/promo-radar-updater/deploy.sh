#!/bin/bash
# 每日自动更新推广信息源数据并上传到 GEO 中台服务器
# 日志：~/Library/Logs/promo-radar-deploy.log

set -euo pipefail

LOG=~/Library/Logs/promo-radar-deploy.log
DIR=/Users/kathy/Documents/vibecoding/geo-content-distribution/tools/promo-radar-updater
NODE=/Users/kathy/.workbuddy/binaries/node/versions/22.22.2-3/bin/node
KEY="/Users/kathy/Documents/geo/密钥/geo内容平台.pem"
SERVER=root@106.75.232.103
REMOTE=/opt/geo-content-distribution/data/promo-radar   # data 目录已挂载进容器，写这里无需重建

echo "===== $(date '+%Y-%m-%d %H:%M:%S') =====" >> "$LOG"

cd "$DIR"
"$NODE" update.js --fetch >> "$LOG" 2>&1 || { echo "update.js 失败，终止" >> "$LOG"; exit 1; }

# 上传到服务器（先确保目录存在）
ssh -i "$KEY" "$SERVER" "mkdir -p $REMOTE" >> "$LOG" 2>&1
scp -q -i "$KEY" "$DIR/ucloud_act.js" "$DIR/ucloud_opc.js" "$SERVER:$REMOTE/" >> "$LOG" 2>&1 \
  && echo "上传成功" >> "$LOG" \
  || { echo "scp 失败" >> "$LOG"; exit 1; }

echo "完成" >> "$LOG"
