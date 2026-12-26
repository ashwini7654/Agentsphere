#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
TARGET_FILE="${BACKUP_DIR}/agentsphere_${TIMESTAMP}.dump"
DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@localhost:5432/agentsphere}"

mkdir -p "$BACKUP_DIR"

echo "Creating PostgreSQL backup at ${TARGET_FILE}..."
pg_dump --format=custom --no-owner --no-privileges "$DB_URL" -f "$TARGET_FILE"

echo "Verifying archive integrity..."
pg_restore --list "$TARGET_FILE" > /dev/null

echo "Backup completed and verified: ${TARGET_FILE}"
