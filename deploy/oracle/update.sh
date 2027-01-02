#!/usr/bin/env bash
# Deploys a commit of main on the Oracle VM and rolls back if the API does not come up healthy. Run on the server:
#
#   bash /opt/poultry/deploy/oracle/update.sh               deploy the latest origin/main
#   bash /opt/poultry/deploy/oracle/update.sh <commit>      deploy that commit (it must be on origin/main)
#   bash /opt/poultry/deploy/oracle/update.sh --rollback    go back to the commit that ran before the last deploy
#
# GitHub Actions (.github/workflows/deploy-api.yml) calls it over SSH after CI passes, and calls --rollback when the
# smoke tests against the live site fail. The commit that ran before each deploy is kept in $STATE_DIR/previous.
set -euo pipefail

# Bash reads a script as it runs, and this one checks out other versions of itself: run from a copy.
if [ -z "${UPDATE_SH_COPY:-}" ]; then
  copy="$(mktemp)"
  cp "$0" "$copy"
  UPDATE_SH_COPY="$copy" exec bash "$copy" "$@"
fi
trap 'rm -f "$UPDATE_SH_COPY"' EXIT

APP_DIR="${APP_DIR:-/opt/poultry}"
STATE_DIR="${STATE_DIR:-$APP_DIR/.deploy}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:5000/api/health}"
HEALTH_WAIT_SECONDS="${HEALTH_WAIT_SECONDS:-120}"
mkdir -p "$STATE_DIR"
cd "$APP_DIR"

wait_healthy() {
  local waited=0
  while [ "$waited" -lt "$HEALTH_WAIT_SECONDS" ]; do
    if curl -fsS -m 5 "$HEALTH_URL" 2>/dev/null | grep -q '"state":"connected"'; then
      return 0
    fi
    sleep 3
    waited=$((waited + 3))
  done
  return 1
}

# Checks out $1, reinstalls the backend and the speech program only when their dependencies changed, and restarts the
# service.
switch_to() {
  local target="$1" before
  before="$(git rev-parse HEAD)"
  git checkout --quiet --detach "$target"
  if ! git diff --quiet "$before" HEAD -- backend/package-lock.json backend/package.json; then
    (cd backend && npm ci --omit=dev)
  fi
  # Listening is an extra: without it the browsers' own speech recognition is used, so a failure stops no deploy.
  if [ -f backend/services/speech/requirements.txt ] &&
    { [ ! -f backend/.speech/ready ] || ! git diff --quiet "$before" HEAD -- backend/services/speech/requirements.txt; }; then
    (cd backend && npm run speech:install) || echo "The speech program was not installed (python3-venv missing?)" >&2
  fi
  sudo systemctl restart poultry-api
}

current="$(git rev-parse HEAD)"

if [ "${1:-}" = "--rollback" ]; then
  [ -s "$STATE_DIR/previous" ] || { echo "Nothing to roll back to ($STATE_DIR/previous is empty)" >&2; exit 1; }
  target="$(cat "$STATE_DIR/previous")"
  echo "== Rolling back $(git rev-parse --short "$current") -> $(git rev-parse --short "$target")"
  switch_to "$target"
  wait_healthy || { echo "The API is not healthy after the rollback either: check journalctl -u poultry-api" >&2; exit 1; }
  echo "$target" > "$STATE_DIR/current"
  echo "Rolled back; the API is healthy"
  exit 0
fi

git fetch --quiet origin main
target="$(git rev-parse "${1:-origin/main}^{commit}")"
if ! git merge-base --is-ancestor "$target" origin/main; then
  echo "$target is not on origin/main; refusing to deploy it" >&2
  exit 1
fi
if [ "$target" = "$current" ]; then
  echo "Already at $(git rev-parse --short "$target"); nothing to deploy"
  wait_healthy || { echo "The API is not healthy" >&2; exit 1; }
  exit 0
fi

# The database must already have every migration the new code expects (backend/scripts/checkMigrations.js).
if [ -f backend/scripts/checkMigrations.js ]; then
  migrations="$(mktemp -d)"
  git archive "$target" supabase/migrations | tar -x -C "$migrations"
  if ! (cd backend && MIGRATIONS_DIR="$migrations/supabase/migrations" node scripts/checkMigrations.js); then
    rm -rf "$migrations"
    echo "Not deploying $(git rev-parse --short "$target"): apply its database migrations first" >&2
    exit 1
  fi
  rm -rf "$migrations"
fi

echo "== Deploying $(git rev-parse --short "$current") -> $(git rev-parse --short "$target")"
echo "$current" > "$STATE_DIR/previous"
switch_to "$target"
if wait_healthy; then
  echo "$target" > "$STATE_DIR/current"
  echo "Deployed $(git rev-parse --short "$target"); the API is healthy"
  exit 0
fi

echo "The API did not become healthy within ${HEALTH_WAIT_SECONDS}s; rolling back" >&2
switch_to "$current"
wait_healthy && echo "Rolled back to $(git rev-parse --short "$current")" >&2
exit 1
