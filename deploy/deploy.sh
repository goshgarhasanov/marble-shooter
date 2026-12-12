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

# A fresh, private (0700) staging directory with an unpredictable name: a
# fixed /tmp path could be pre-created or swapped by another local user, and
# whatever is in it is installed as root below.
STAGE="$(ssh "$SERVER" 'mktemp -d /tmp/marble-deploy.XXXXXXXXXX')"
case "$STAGE" in /tmp/marble-deploy.*) ;; *) echo "bad staging dir: $STAGE" >&2; exit 1 ;; esac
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
