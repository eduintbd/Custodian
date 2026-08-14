#!/usr/bin/env bash
set -euo pipefail

DB_NAME="${CUSTODIAN_DB:-custodian_erp}"
DB_USER="${CUSTODIAN_DB_USER:-postgres}"
DB_HOST="${CUSTODIAN_DB_HOST:-localhost}"
DB_PORT="${CUSTODIAN_DB_PORT:-5432}"

echo "Running schema tests against database: $DB_NAME"

PASS=0
FAIL=0

for test_file in db/tests/t*.sql; do
  filename=$(basename "$test_file")
  echo "  Running: $filename"
  if psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -f "$test_file" -v ON_ERROR_STOP=1 > /dev/null 2>&1; then
    echo "  PASS: $filename"
    PASS=$((PASS + 1))
  else
    echo "  FAIL: $filename"
    FAIL=$((FAIL + 1))
  fi
done

echo ""
echo "Results: $PASS passed, $FAIL failed"
if [ "$FAIL" -gt 0 ]; then
  exit 1
fi
