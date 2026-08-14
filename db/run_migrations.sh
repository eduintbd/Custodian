#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${CUSTODIAN_DB:-custodian_erp}"
DB_USER="${CUSTODIAN_DB_USER:-postgres}"
DB_HOST="${CUSTODIAN_DB_HOST:-localhost}"
DB_PORT="${CUSTODIAN_DB_PORT:-5432}"

echo "Running migrations against database: $DB_NAME"

for migration in db/migrations/V*.sql; do
  filename=$(basename "$migration")
  echo "  Applying: $filename"
  psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -f "$migration" -v ON_ERROR_STOP=1
  echo "  Done: $filename"
done

echo "All migrations applied successfully."
