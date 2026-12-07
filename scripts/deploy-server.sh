#!/usr/bin/env bash
# Deploy the committed main branch to the ticketat server (app.hafezon.site).
# Builds a clean copy (no uncommitted changes) with .env.local, then uploads to /var/www/hafezon.
# Only touches /var/www/hafezon — other sites on the server are not affected.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="$(mktemp -d)"
trap 'git -C "$ROOT" worktree remove --force "$BUILD_DIR" >/dev/null 2>&1 || true' EXIT

[ -f "$ROOT/.env.local" ] || { echo "Missing .env.local (Supabase keys) — build would show a blank page"; exit 1; }

git -C "$ROOT" fetch -q origin
git -C "$ROOT" worktree add -f -q --detach "$BUILD_DIR" origin/main
cp "$ROOT/.env.local" "$BUILD_DIR/"
cd "$BUILD_DIR"
npm ci --no-audit --no-fund >/dev/null
npm run build

grep -q "supabase.co" dist/assets/index-*.js || { echo "Supabase URL missing from build"; exit 1; }

rsync -az --delete dist/ ticketat:/var/www/hafezon/
ssh ticketat 'sudo chmod -R a+rX /var/www/hafezon'
echo "Deployed $(git rev-parse --short HEAD) to app.hafezon.site"
