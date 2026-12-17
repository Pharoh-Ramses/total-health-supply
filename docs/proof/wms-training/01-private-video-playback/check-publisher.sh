#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d "$PWD/.check-training.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{packages/backend/{convex/lib,scripts},apps/wms/app/training,docs/inventory-training}
cp packages/backend/scripts/training-media.ts "$tmp/packages/backend/scripts"
cp packages/backend/convex/lib/tigris.ts "$tmp/packages/backend/convex/lib"
cp packages/backend/training-videos.json "$tmp/packages/backend"
cp apps/wms/app/training/lessons.ts "$tmp/apps/wms/app/training"
cd "$tmp"
printf '0000ftyp' > docs/inventory-training/01-find-stock.mp4
cat > storage.ts <<'TS'
globalThis.fetch = async (request) => {
  const path = new URL(request.url).search;
  const mode = process.env.CASE;
  if (path === "?policyStatus") {
    if (mode === "unavailable") return new Response(null, { status: 403 });
    return new Response(`<PolicyStatus><IsPublic>${mode === "public"}</IsPublic></PolicyStatus>`);
  }
  if (mode !== "cache" || request.method !== "GET") throw Error("Unexpected object request");
  return new Response("0000ftyp", {
    headers: { "content-type": "video/mp4", "cache-control": "public, max-age=3600" },
  });
};
TS
export TIGRIS_TRAINING_BUCKET=fixture TIGRIS_TRAINING_ACCESS_KEY_ID=test TIGRIS_TRAINING_SECRET_ACCESS_KEY=test
for scenario in public unavailable cache; do
  if CASE="$scenario" bun --preload ./storage.ts packages/backend/scripts/training-media.ts publish inventory > output 2>&1; then
    exit 1
  fi
  echo "$scenario"
  if [[ $scenario == cache ]]; then
    grep -F 'error: Invalid remote video: 01-find-stock' output
  else
    grep -F 'error: Could not confirm the training bucket is private. No videos uploaded.' output
  fi
  cmp packages/backend/training-videos.json ../packages/backend/training-videos.json
done
