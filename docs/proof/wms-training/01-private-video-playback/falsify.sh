#!/usr/bin/env bash
set -eu
d=$(mktemp -d "$PWD/packages/backend/negative.XXXXXX")
trap 'rm -rf "$d"' EXIT
cp -R packages/backend/{convex,testing.ts,training-videos.json,vitest.config.ts,tsconfig.json,package.json} "$d/"
cd "$d"
../../../node_modules/.bin/vitest run convex/training.test.ts -t 'only staff can request playback'
sed -i 's|import { staffAction } from "./lib/access";|import { action as staffAction } from "./_generated/server";|' convex/training.ts
set -o pipefail
../../../node_modules/.bin/vitest run convex/training.test.ts -t 'only staff can request playback' 2>&1 | sed -E 's#https?://[^ "]+#[test URL omitted]#g'
