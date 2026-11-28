#!/usr/bin/env bash
# Nightly backup of the app's tables (schema "public") from Supabase, run by the poultry-backup systemd timer
# (deploy/oracle/harden.sh). Keeps the newest $BACKUP_KEEP dumps in $BACKUP_DIR as kukkut-<UTC time>.sql.gz and,
# when BACKUP_UPLOAD_URL is set in backend/.env, also uploads each one to Oracle Object Storage through that
# pre-authenticated request URL (it ends in /o/).
#
# Sign-in accounts live in Supabase's own "auth" schema and are not part of this dump. Restore: docs/deploy.md.
set -euo pipefail
APP_DIR="${APP_DIR:-/opt/poultry}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
BACKUP_KEEP="${BACKUP_KEEP:-7}"

env_value() { grep -E "^$1=" "$APP_DIR/backend/.env" | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true; }

db_url="$(env_value BACKUP_DATABASE_URL)"
if [ -z "$db_url" ]; then
  # pg_dump cannot run through Supabase's transaction pooler (6543); the same host takes session connections on 5432.
  db_url="$(env_value DATABASE_URL | sed -E 's#(\.pooler\.supabase\.com):6543#\1:5432#')"
fi
case "$db_url" in postgres://*|postgresql://*) ;; *) echo "DATABASE_URL is not a Postgres URL" >&2; exit 1 ;; esac

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
file="$BACKUP_DIR/kukkut-$(date -u +%Y-%m-%dT%H%MZ).sql.gz"
pg_dump --dbname="$db_url" --schema=public --no-owner --no-privileges | gzip -9 > "$file.partial"
mv "$file.partial" "$file"
chmod 600 "$file"
echo "Backup written: $file ($(du -h "$file" | cut -f1))"

upload_url="$(env_value BACKUP_UPLOAD_URL)"
if [ -n "$upload_url" ]; then
  curl -fsS -m 300 -T "$file" "${upload_url%/}/$(basename "$file")"
  echo "Uploaded to Object Storage"
fi

ls -1t "$BACKUP_DIR"/kukkut-*.sql.gz | tail -n +"$((BACKUP_KEEP + 1))" | xargs -r rm -f
