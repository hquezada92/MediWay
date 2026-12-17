#!/usr/bin/env bash
# Replicates the S3-compatible document bucket (already AES-256-GCM encrypted at the app layer)
# to a backup destination (local directory or off-site S3 bucket with versioning/Object Lock).
#
# Usage:
#   SOURCE_BUCKET=mediway-docs BACKUP_DEST=s3://mediway-backups-dr/docs ./infra/scripts/backup-storage.sh
#   # LocalStack / MinIO example:
#   SOURCE_ENDPOINT=http://localhost:4566 SOURCE_BUCKET=mediway-docs \
#     BACKUP_DEST=./backups/storage ./infra/scripts/backup-storage.sh

set -euo pipefail
umask 077

SOURCE_BUCKET="${SOURCE_BUCKET:?Set SOURCE_BUCKET (e.g. mediway-docs)}"
BACKUP_DEST="${BACKUP_DEST:?Set BACKUP_DEST (local path or s3://bucket/prefix)}"

AWS_ARGS=()
if [[ -n "${SOURCE_ENDPOINT:-}" ]]; then
  AWS_ARGS+=(--endpoint-url "$SOURCE_ENDPOINT")
fi

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
echo "[backup-storage] Syncing s3://${SOURCE_BUCKET} -> ${BACKUP_DEST} (${TIMESTAMP})"

if [[ "$BACKUP_DEST" == s3://* ]]; then
  aws "${AWS_ARGS[@]}" s3 sync "s3://${SOURCE_BUCKET}" "$BACKUP_DEST" --sse AES256
else
  mkdir -p "$BACKUP_DEST"
  aws "${AWS_ARGS[@]}" s3 sync "s3://${SOURCE_BUCKET}" "$BACKUP_DEST"
fi

echo "[backup-storage] Sync complete. Reminder: blobs remain AES-256-GCM encrypted; keep Security:FieldEncryptionKey backed up separately in KMS."
