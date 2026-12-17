#!/usr/bin/env bash
# Creates a compressed, checksummed PostgreSQL logical backup (custom format, preserves RLS DDL).
# Supports either host `pg_dump` or `DOCKER_CONTAINER=<name>` (e.g. mediway-postgres).
#
# Usage:
#   PGHOST=localhost PGPORT=5432 PGDATABASE=mediway PGUSER=mediway PGPASSWORD=... \
#     BACKUP_DIR=/var/backups/mediway ./infra/scripts/backup-postgres.sh
#
# Optional env vars:
#   DOCKER_CONTAINER      Run pg_dump inside the named Docker container instead of host pg_dump
#   BACKUP_DIR            Destination directory (default: ./backups/postgres)
#   BACKUP_KEEP_DAYS      Delete local backups older than N days (default: 30; 0 disables)
#   BACKUP_GPG_RECIPIENT  Encrypt dump with GPG public key (optional)
#   BACKUP_S3_URI         Upload artifact + checksum to s3://bucket/prefix/ via AWS CLI (optional)

set -euo pipefail
umask 077

BACKUP_DIR="${BACKUP_DIR:-./backups/postgres}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-30}"
PGDATABASE="${PGDATABASE:-mediway}"
PGUSER="${PGUSER:-mediway}"
PGHOST="${PGHOST:-localhost}"
PGPORT="${PGPORT:-5432}"

mkdir -p "$BACKUP_DIR"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP_FILE="${BACKUP_DIR}/mediway-pg-${TIMESTAMP}.dump"

echo "[backup-postgres] Starting backup of database '${PGDATABASE}' -> ${DUMP_FILE}"

if [[ -n "${DOCKER_CONTAINER:-}" ]]; then
  docker exec -e PGPASSWORD="${PGPASSWORD:-}" "$DOCKER_CONTAINER" \
    pg_dump --format=custom --compress=9 --no-owner -U "$PGUSER" -d "$PGDATABASE" > "$DUMP_FILE"
else
  pg_dump --format=custom --compress=9 --no-owner \
    -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" -f "$DUMP_FILE"
fi

if [[ ! -s "$DUMP_FILE" ]]; then
  echo "[backup-postgres] ERROR: dump file is empty." >&2
  rm -f "$DUMP_FILE"
  exit 1
fi

ARTIFACT="$DUMP_FILE"
if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes --trust-model always --encrypt --recipient "$BACKUP_GPG_RECIPIENT" \
    --output "${DUMP_FILE}.gpg" "$DUMP_FILE"
  rm -f "$DUMP_FILE"
  ARTIFACT="${DUMP_FILE}.gpg"
fi

sha256sum "$ARTIFACT" > "${ARTIFACT}.sha256"
echo "[backup-postgres] Created $(basename "$ARTIFACT") ($(du -h "$ARTIFACT" | cut -f1))"

if [[ -n "${BACKUP_S3_URI:-}" ]]; then
  echo "[backup-postgres] Uploading to ${BACKUP_S3_URI}"
  aws s3 cp "$ARTIFACT" "${BACKUP_S3_URI%/}/$(basename "$ARTIFACT")" --sse AES256
  aws s3 cp "${ARTIFACT}.sha256" "${BACKUP_S3_URI%/}/$(basename "$ARTIFACT").sha256" --sse AES256
fi

if [[ "$BACKUP_KEEP_DAYS" -gt 0 ]]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'mediway-pg-*.dump*' \) -mtime "+${BACKUP_KEEP_DAYS}" -delete
fi

echo "[backup-postgres] Done."
