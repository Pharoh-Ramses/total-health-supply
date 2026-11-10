#!/usr/bin/env bash
# Production builds push the Convex backend before building the WMS, so screens
# never go live ahead of the functions they call. Previews only build.
set -euo pipefail

if [ "${VERCEL_ENV:-}" != "production" ]; then
  exec npx next build
fi

if [ -z "${CONVEX_DEPLOY_KEY:-}" ]; then
  echo "CONVEX_DEPLOY_KEY is not set for Production, so the backend cannot deploy with these screens." >&2
  exit 1
fi

cd ../../packages/backend
exec npx convex deploy -y --cmd-url-env-var-name NEXT_PUBLIC_CONVEX_URL --cmd "cd ../../apps/wms && npx next build"
