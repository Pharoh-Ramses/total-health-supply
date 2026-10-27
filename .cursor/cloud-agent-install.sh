#!/usr/bin/env bash
# Idempotent Cloud Agent install: Bun, workspace deps, local Convex, app env files.
set -euo pipefail

if [[ ! -f package.json ]] || ! grep -q '"name": "total-health-supply"' package.json; then
  echo "Run this install from the total-health-supply repository root." >&2
  exit 1
fi

if ! command -v bun >/dev/null 2>&1 || [[ "$(bun --version)" != "1.3.14" ]]; then
  curl -fsSL https://bun.sh/install | bash -s "bun-v1.3.14"
fi
sudo ln -sf "${HOME}/.bun/bin/bun" /usr/local/bin/bun
if [[ -x "${HOME}/.bun/bin/bunx" ]]; then
  sudo ln -sf "${HOME}/.bun/bin/bunx" /usr/local/bin/bunx
fi

bun install --frozen-lockfile

# `convex dev` is the long-running backend (started separately). Push once here
# only when that backend is not already up, so install can be rerun safely.
if curl -sf -o /dev/null --max-time 2 http://127.0.0.1:3210/version \
  && [[ -f packages/backend/.env.local ]]; then
  echo "Local Convex is already running; skipping convex dev --once."
else
  (
    cd packages/backend
    # A cloud CONVEX_DEPLOYMENT in the environment overrides .env.local and
    # makes the CLI ask for an interactive login. Agents provision local.
    if [[ -f .env.local ]]; then
      current="$(grep -E '^CONVEX_DEPLOYMENT=' .env.local | head -n1 | cut -d= -f2- || true)"
      if [[ -n "${current}" && "${current}" != anonymous:* ]]; then
        rm -f .env.local
      fi
    fi
    env -u CONVEX_DEPLOYMENT -u CONVEX_DEPLOY_KEY \
      CONVEX_AGENT_MODE=anonymous \
      bunx convex dev --once
  )
fi

CONVEX_URL="$(grep -E '^CONVEX_URL=' packages/backend/.env.local | head -n1 | cut -d= -f2- | tr -d '"' | tr -d "'")"
if [[ -z "${CONVEX_URL}" ]]; then
  echo "CONVEX_URL missing from packages/backend/.env.local" >&2
  exit 1
fi

upsert_env() {
  local file="$1"
  local key="$2"
  local value="$3"
  local tmp
  mkdir -p "$(dirname "${file}")"
  touch "${file}"
  tmp="$(mktemp)"
  grep -v "^${key}=" "${file}" > "${tmp}" || true
  printf '%s=%s\n' "${key}" "${value}" >> "${tmp}"
  mv "${tmp}" "${file}"
}

# Copy injected development secrets into gitignored env files. Never echo values.
copy_env_if_set() {
  local file="$1"
  local key="$2"
  if [[ -n "${!key:-}" ]]; then
    upsert_env "${file}" "${key}" "${!key}"
  fi
}

set_if_missing() {
  local file="$1"
  local key="$2"
  local value="$3"
  mkdir -p "$(dirname "${file}")"
  touch "${file}"
  if ! grep -q "^${key}=" "${file}"; then
    printf '%s=%s\n' "${key}" "${value}" >> "${file}"
  fi
}

upsert_env apps/web/.env.local NEXT_PUBLIC_CONVEX_URL "${CONVEX_URL}"
upsert_env apps/wms/.env.local NEXT_PUBLIC_CONVEX_URL "${CONVEX_URL}"
set_if_missing apps/web/.env.local NEXT_PUBLIC_SITE_URL "http://localhost:3000"
set_if_missing apps/wms/.env.local WMS_ADMIN_ORG_SLUG "admin"

WEB_KEYS=(
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  CLERK_SECRET_KEY
  NEXT_PUBLIC_CLERK_SIGN_IN_URL
  NEXT_PUBLIC_CLERK_SIGN_UP_URL
  NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL
  NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL
  NEXT_PUBLIC_SQUARE_APPLICATION_ID
  NEXT_PUBLIC_SQUARE_LOCATION_ID
  SQUARE_ACCESS_TOKEN
  SQUARE_ENVIRONMENT
  SENDGRID_API_KEY
)
WMS_KEYS=(
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
  CLERK_SECRET_KEY
  NEXT_PUBLIC_CLERK_SIGN_IN_URL
  NEXT_PUBLIC_CLERK_SIGN_UP_URL
  NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL
  NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL
)

for key in "${WEB_KEYS[@]}"; do
  copy_env_if_set apps/web/.env.local "${key}"
done
for key in "${WMS_KEYS[@]}"; do
  copy_env_if_set apps/wms/.env.local "${key}"
done
if [[ -z "${CONTACT_EMAIL_FROM:-}" && -n "${SENDGRID_FROM_EMAIL:-}" ]]; then
  upsert_env apps/web/.env.local CONTACT_EMAIL_FROM "${SENDGRID_FROM_EMAIL}"
elif [[ -n "${CONTACT_EMAIL_FROM:-}" ]]; then
  upsert_env apps/web/.env.local CONTACT_EMAIL_FROM "${CONTACT_EMAIL_FROM}"
fi
