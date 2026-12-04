#!/usr/bin/env bash
set -euo pipefail

if [ "${1:-}" = "" ]; then
  echo "Usage: DATABASE_URL=... ./scripts/restore-db.sh <file.dump>"
  exit 1
fi

: "${DATABASE_URL:?DATABASE_URL wajib diisi}"
FILE="$1"

if [ ! -f "$FILE" ]; then
  echo "File backup tidak ditemukan: $FILE"
  exit 1
fi

echo "PERINGATAN: restore akan mengganti data pada database target."
read -r -p "Ketik 'RESTORE' untuk melanjutkan: " confirmation
if [ "$confirmation" != "RESTORE" ]; then
  echo "Dibatalkan."
  exit 1
fi

pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$DATABASE_URL" "$FILE"
echo "Restore selesai."
