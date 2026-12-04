#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL wajib diisi}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="${BACKUP_DIR}/event-platform-${STAMP}.dump"

mkdir -p "$BACKUP_DIR"
pg_dump --format=custom --no-owner --no-privileges --file="$FILE" "$DATABASE_URL"

echo "Backup tersimpan: $FILE"
echo "Restore dengan: DATABASE_URL=... ./scripts/restore-db.sh $FILE"
