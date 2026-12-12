#!/usr/bin/env bash
# Build locally, upload, migrate with the owner role, restart.
#   SERVER=deploy@marble.example.com ./deploy/deploy.sh
set -euo pipefail
: "${SERVER:?set SERVER=user@host}"
cd "$(dirname "$0")/.."

npm ci
npm test
npm audit --omit=dev --audit-level=high
npm run build:online

STAGE="/tmp/marble-deploy-$$"
ssh "$SERVER" "mkdir -p $STAGE"
rsync -a --delete dist/ "$SERVER:$STAGE/web/"
rsync -a dist-server/index.mjs dist-server/admin.mjs dist-server/replayWorker.mjs package.json package-lock.json "$SERVER:$STAGE/api/"

ssh -t "$SERVER" "set -e
  sudo rsync -a --delete --chown=root:root $STAGE/web/ /srv/marble/web/
  sudo rsync -a --chown=root:root $STAGE/api/ /srv/marble/api/
  cd /srv/marble/api && sudo npm ci --omit=dev --ignore-scripts
  sudo sh -c 'set -a; . /etc/marble/owner.env; set +a; node /srv/marble/api/index.mjs --migrate-only'
  sudo systemctl restart marble-api
  rm -rf $STAGE
  curl -fsS https://\$(sudo grep -oP '(?<=https://)[^/]+' /etc/marble/api.env)/api/health"
echo "deployed"
