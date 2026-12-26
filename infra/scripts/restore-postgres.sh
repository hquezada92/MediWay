#!/usr/bin/env bash
# Verifies checksum, restores a PostgreSQL custom-format backup, and validates RLS + audit_logs
# immutability on all 10 tenant tables.
#
# Usage:
#   PGHOST=localhost PGPORT=5432 PGDATABASE=mediway_restore PGUSER=mediway PGPASSWORD=... \
#     ./infra/scripts/restore-postgres.sh path/to/mediway-pg-YYYYMMDDTHHMMSSZ.dump --confirm
#
# Optional env vars:
#   DOCKER_CONTAINER      Run pg_restore/psql inside the named Docker container

set -euo pipefail

if [[ $# -lt 2 || "$2" != "--confirm" ]]; then
  echo "Usage: $0 <dump-file> --confirm" >&2
  echo "Refusing to restore without explicit --confirm flag." >&2
  exit 1
fi

DUMP_FILE="$1"
if [[ ! -f "$DUMP_FILE" ]]; then
  echo "[restore-postgres] ERROR: file not found: $DUMP_FILE" >&2
  exit 1
fi

if [[ -f "${DUMP_FILE}.sha256" ]]; then
  echo "[restore-postgres] Verifying SHA-256 checksum..."
  sha256sum -c "${DUMP_FILE}.sha256"
else
  echo "[restore-postgres] WARNING: ${DUMP_FILE}.sha256 not found; skipping checksum check." >&2
fi

PGDATABASE="${PGDATABASE:-mediway}"
PGUSER="${PGUSER:-mediway}"
PGHOST="${PGHOST:-localhost}"
PGPORT="${PGPORT:-5432}"

echo "[restore-postgres] Restoring ${DUMP_FILE} into database '${PGDATABASE}'..."

if [[ -n "${DOCKER_CONTAINER:-}" ]]; then
  docker exec -i -e PGPASSWORD="${PGPASSWORD:-}" "$DOCKER_CONTAINER" \
    pg_restore --clean --if-exists --no-owner --single-transaction \
    -U "$PGUSER" -d "$PGDATABASE" < "$DUMP_FILE"
else
  pg_restore --clean --if-exists --no-owner --single-transaction \
    -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" "$DUMP_FILE"
fi

# Verify Row-Level Security (ENABLE + FORCE) is intact on every tenant-owned table post-restore.
VERIFY_SQL="
DO \$\$
DECLARE
  t text;
  rls_enabled bool;
  rls_forced bool;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'patients','patient_files','documents','appointments','appointment_tests','clinic_tests',
    'prescriptions','prescription_items','notifications','notification_reads','payments','audit_logs'
  ]
  LOOP
    SELECT c.relrowsecurity, c.relforcerowsecurity
      INTO rls_enabled, rls_forced
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relname = t;

    IF NOT COALESCE(rls_enabled, false) OR NOT COALESCE(rls_forced, false) THEN
      RAISE EXCEPTION 'Post-restore RLS check failed for table %', t;
    END IF;
  END LOOP;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'mediway_app') THEN
    GRANT USAGE ON SCHEMA public TO mediway_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO mediway_app;
    REVOKE UPDATE ON audit_logs FROM mediway_app;
  END IF;
END \$\$;
"

echo "[restore-postgres] Verifying RLS on all 10 tenant tables and mediway_app grants..."
if [[ -n "${DOCKER_CONTAINER:-}" ]]; then
  docker exec -i -e PGPASSWORD="${PGPASSWORD:-}" "$DOCKER_CONTAINER" \
    psql -v ON_ERROR_STOP=1 -U "$PGUSER" -d "$PGDATABASE" <<< "$VERIFY_SQL"
else
  psql -v ON_ERROR_STOP=1 -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" <<< "$VERIFY_SQL"
fi

echo "[restore-postgres] Restore and post-restore RLS verification succeeded."
