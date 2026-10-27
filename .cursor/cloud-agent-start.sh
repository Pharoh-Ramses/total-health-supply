#!/usr/bin/env bash
# Boot local Convex plus the storefront (3000) and WMS (3001). Safe to rerun.
set -euo pipefail

export PATH="/usr/local/bin:${PATH}"

if [[ ! -f package.json ]] || ! grep -q '"name": "total-health-supply"' package.json; then
  echo "Run this start script from the total-health-supply repository root." >&2
  exit 1
fi

ROOT="$(pwd)"

http_ok() {
  curl -sf -o /dev/null --max-time 2 "$1"
}

wait_http() {
  local url="$1"
  local name="$2"
  local i
  for i in $(seq 1 90); do
    if http_ok "${url}"; then
      echo "${name} is ready at ${url}"
      return 0
    fi
    sleep 1
  done
  echo "${name} did not become ready at ${url}" >&2
  return 1
}

ensure_session() {
  local name="$1"
  local dir="$2"
  local cmd="$3"
  local url="$4"
  if http_ok "${url}"; then
    echo "${name} already listening at ${url}"
    return 0
  fi
  if tmux has-session -t "${name}" 2>/dev/null; then
    tmux kill-session -t "${name}"
  fi
  tmux new-session -d -s "${name}" -c "${dir}" -- bash -lc "${cmd}"
}

ensure_session convex "${ROOT}/packages/backend" \
  "env -u CONVEX_DEPLOYMENT -u CONVEX_DEPLOY_KEY CONVEX_AGENT_MODE=anonymous bunx convex dev 2>&1 | tee /tmp/convex-dev.log" \
  "http://127.0.0.1:3210/version"

wait_http "http://127.0.0.1:3210/version" "convex"

ensure_session web "${ROOT}" \
  "bun run dev:web 2>&1 | tee /tmp/web-dev.log" \
  "http://127.0.0.1:3000"

ensure_session wms "${ROOT}" \
  "bun run dev:wms 2>&1 | tee /tmp/wms-dev.log" \
  "http://127.0.0.1:3001"

wait_http "http://127.0.0.1:3000" "web"
wait_http "http://127.0.0.1:3001" "wms"
