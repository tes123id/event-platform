#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000}"
WEB_URL="${WEB_URL:-http://localhost:5173}"

check() {
  local name="$1"
  local url="$2"
  local expected="$3"
  local status
  status="$(curl -fsS -o /dev/null -w '%{http_code}' "$url" || true)"
  if [ "$status" != "$expected" ]; then
    echo "FAIL $name: expected $expected, got $status ($url)"
    exit 1
  fi
  echo "OK   $name ($status)"
}

check "API liveness" "${BASE_URL}/health" "200"
check "API readiness" "${BASE_URL}/health/ready" "200"
check "Web SPA" "${WEB_URL}/" "200"

echo "Smoke test selesai."
