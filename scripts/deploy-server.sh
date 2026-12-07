#!/usr/bin/env bash
# Deploy the committed main branch to the ticketat server (app.hafezon.site):
#   - front end  → /var/www/hafezon (static files served by nginx)
#   - API        → /opt/hafezon-api (systemd service hafezon-api, 127.0.0.1:3200)
# Builds from a clean copy of origin/main, so uncommitted changes are never shipped.
# Only touches hafezon's own folders/service — other apps on the server are not affected.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="$(mktemp -d)"
trap 'git -C "$ROOT" worktree remove --force "$BUILD_DIR" >/dev/null 2>&1 || true' EXIT

git -C "$ROOT" fetch -q origin
git -C "$ROOT" worktree add -f -q --detach "$BUILD_DIR" origin/main
cd "$BUILD_DIR"

# Front end
npm ci --no-audit --no-fund >/dev/null
npm run build
rsync -az --delete dist/ ticketat:/var/www/hafezon/
ssh ticketat 'sudo chmod -R a+rX /var/www/hafezon'

# API (schema is idempotent; restart only this service)
rsync -az --delete --exclude node_modules server/ ticketat:/opt/hafezon-api/
ssh ticketat 'set -e
  cd /opt/hafezon-api && npm ci --omit=dev --no-audit --no-fund >/dev/null
  DBURL=$(sudo grep ^DATABASE_URL= /etc/hafezon-api.env | cut -d= -f2-)
  psql "$DBURL" -q -v ON_ERROR_STOP=1 -f schema.sql 2>&1 | grep -v NOTICE || true
  sudo systemctl restart hafezon-api
  sleep 2
  curl -sf 127.0.0.1:3200/api/health >/dev/null && echo "API healthy"'

echo "Deployed $(git rev-parse --short HEAD) to app.hafezon.site"
