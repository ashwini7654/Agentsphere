#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <path-to-backup.dump>"
  exit 1
fi

BACKUP_FILE="$1"
DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@localhost:5432/agentsphere}"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "Backup file not found: $BACKUP_FILE"
  exit 1
fi

echo "Verifying backup archive before restore..."
pg_restore --list "$BACKUP_FILE" > /dev/null

echo "Restoring backup into target database..."
pg_restore --clean --if-exists --no-owner --no-privileges -d "$DB_URL" "$BACKUP_FILE"

echo "Verifying restored tables..."
psql "$DB_URL" -c "SELECT COUNT(*) AS tenant_count FROM tenants;"

echo "Restore completed successfully."
