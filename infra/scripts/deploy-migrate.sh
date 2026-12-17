#!/usr/bin/env bash
# Pre-deploy EF Core migration helper. Runs as the database OWNER (`MEDIWAY_DB`) — never from the
# least-privilege runtime API container (`mediway_app`).
#
# Usage:
#   # Generate an idempotent SQL script for review / change control:
#   ./infra/scripts/deploy-migrate.sh --script-only ./migrations-idempotent.sql
#
#   # Apply migrations directly to target DB (requires MEDIWAY_DB owner connection string):
#   MEDIWAY_DB="Host=...;Database=mediway;Username=mediway;Password=...;SSL Mode=Require" \
#     ./infra/scripts/deploy-migrate.sh

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${REPO_ROOT}/backend"

if ! dotnet ef --version >/dev/null 2>&1; then
  dotnet tool restore >/dev/null
fi

BUILD_ARGS=()
if [[ "${SKIP_BUILD:-0}" == "1" ]]; then
  BUILD_ARGS+=(--no-build)
fi

echo "[deploy-migrate] Verifying EF model matches migrations..."
dotnet ef migrations has-pending-model-changes \
  --project src/MediWay.Infrastructure \
  --startup-project src/MediWay.Api \
  "${BUILD_ARGS[@]}"

if [[ "${1:-}" == "--script-only" ]]; then
  OUT_FILE="${2:-./mediway-migrations.sql}"
  echo "[deploy-migrate] Generating idempotent SQL migration script -> ${OUT_FILE}"
  dotnet ef migrations script --idempotent \
    --project src/MediWay.Infrastructure \
    --startup-project src/MediWay.Api \
    "${BUILD_ARGS[@]}" \
    --output "$OUT_FILE"
  echo "[deploy-migrate] Generated ${OUT_FILE}."
  exit 0
fi

if [[ -z "${MEDIWAY_DB:-}" ]]; then
  echo "[deploy-migrate] ERROR: MEDIWAY_DB (owner connection string) must be set to apply migrations." >&2
  exit 1
fi

echo "[deploy-migrate] Applying EF Core migrations using owner credentials..."
dotnet ef database update \
  --project src/MediWay.Infrastructure \
  --startup-project src/MediWay.Api \
  "${BUILD_ARGS[@]}"

echo "[deploy-migrate] Migrations applied successfully."
