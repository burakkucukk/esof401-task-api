#!/usr/bin/env bash
# Generate demo traffic so the Grafana dashboard, alert rule and Loki logs have data.
# Usage: bash scripts/generate-traffic.sh [base_url]     (default: http://localhost:3000)
set -euo pipefail

BASE_URL="${1:-http://localhost:3000}"
JSON='Content-Type: application/json'
ok=0; client_err=0; server_err=0

# call METHOD PATH [BODY] -> prints one readable line and counts the status class
call() {
  local method=$1 path=$2 body=${3:-} code
  if [[ -n $body ]]; then
    code=$(curl -s -o /dev/null -w '%{http_code}' -X "$method" -H "$JSON" -d "$body" "$BASE_URL$path")
  else
    code=$(curl -s -o /dev/null -w '%{http_code}' -X "$method" "$BASE_URL$path")
  fi
  case $code in
    2*) ok=$((ok + 1)); colour='\033[32m' ;;
    4*) client_err=$((client_err + 1)); colour='\033[33m' ;;
    *)  server_err=$((server_err + 1)); colour='\033[31m' ;;
  esac
  printf "  ${colour}%s\033[0m  %-6s %s\n" "$code" "$method" "$path"
}

section() { printf '\n\033[1m== %s ==\033[0m\n' "$1"; }

curl -sf "$BASE_URL/health" > /dev/null || { echo "API not reachable at $BASE_URL - is the stack running?"; exit 1; }
echo "Sending demo traffic to $BASE_URL"

section "1. Normal CRUD traffic (info logs)"
for i in $(seq 1 8); do
  call GET  /api/tasks
  id=$(curl -s -X POST -H "$JSON" -d "{\"title\":\"Demo task #$i\"}" "$BASE_URL/api/tasks" | sed -E 's/.*"id":([0-9]+).*/\1/')
  ok=$((ok + 1)); printf "  \033[32m201\033[0m  POST   /api/tasks (created id %s)\n" "$id"
  call PATCH  "/api/tasks/$id" '{"completed":true}'
  call GET    /health
  if (( i % 2 == 0 )); then call DELETE "/api/tasks/$id"; fi
done
call GET /

section "2. Slow requests, 600-1200 ms each (warn logs)"
for _ in $(seq 1 5); do call GET /api/demo/slow; done

section "3. Invalid input & missing IDs: 400/404 (warn logs)"
call POST   /api/tasks '{"title":""}'
call POST   /api/tasks '{"wrong":"field"}'
call POST   /api/tasks '{"title":'
call PATCH  /api/tasks/99999 '{"completed":true}'
call DELETE /api/tasks/99999
call GET    /does-not-exist

section "4. Server errors: 500 (error logs)"
for _ in $(seq 1 6); do call GET /api/demo/error; done

printf '\n\033[1mDone:\033[0m %d x 2xx, %d x 4xx, %d x 5xx\n' "$ok" "$client_err" "$server_err"
echo "Grafana: http://localhost:3001   Prometheus: http://localhost:9090   Loki: http://localhost:3100"
echo "Tip: to fire the 'High 5xx Error Rate' alert, run:"
echo "  for i in \$(seq 90); do curl -s -o /dev/null $BASE_URL/api/demo/error; sleep 1; done"
