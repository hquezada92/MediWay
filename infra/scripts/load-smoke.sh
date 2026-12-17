#!/usr/bin/env bash
# Zero-dependency curl concurrency smoke load test (fallback when k6 is not installed).
# Usage:
#   BASE_URL=http://localhost:5080 REQUESTS=40 CONCURRENCY=8 ./infra/scripts/load-smoke.sh

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:5080}"
EMAIL="${EMAIL:-doctor@democlinic.local}"
PASSWORD="${PASSWORD:-MediWay#Dev1}"
REQUESTS="${REQUESTS:-40}"
CONCURRENCY="${CONCURRENCY:-8}"

echo "[load-smoke] Authenticating against ${BASE_URL}..."
TOKEN="$(curl -sf -X POST "${BASE_URL}/api/v1/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\"}" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["accessToken"])')"

if [[ -z "$TOKEN" ]]; then
  echo "[load-smoke] ERROR: Failed to obtain access token." >&2
  exit 1
fi

TMP_OUT="$(mktemp /tmp/mw-load-smoke.XXXXXX)"
trap 'rm -f "$TMP_OUT"' EXIT

echo "[load-smoke] Sending ${REQUESTS} concurrent requests (concurrency=${CONCURRENCY}) to /api/v1/patients..."
seq 1 "$REQUESTS" | xargs -P "$CONCURRENCY" -I{} bash -c '
  res=$(curl -s -o /dev/null -w "%{http_code} %{time_total}" \
    -H "Authorization: Bearer '"$TOKEN"'" \
    -H "X-Correlation-ID: load-smoke-{}" \
    "'"$BASE_URL"'/api/v1/patients?page=1&pageSize=20")
  echo "$res" >> "'"$TMP_OUT"'"
'

python3 - "$TMP_OUT" <<'PY'
import sys
rows = [line.strip().split() for line in open(sys.argv[1]) if line.strip()]
total = len(rows)
ok = sum(1 for code, _ in rows if code == "200")
times_ms = sorted(float(t) * 1000.0 for _, t in rows)
p50 = times_ms[int(0.50 * (total - 1))] if times_ms else 0.0
p95 = times_ms[int(0.95 * (total - 1))] if times_ms else 0.0
p99 = times_ms[int(0.99 * (total - 1))] if times_ms else 0.0
print(f"[load-smoke] Completed {ok}/{total} OK | p50={p50:.1f}ms p95={p95:.1f}ms p99={p99:.1f}ms")
if ok != total:
    sys.exit(1)
PY
