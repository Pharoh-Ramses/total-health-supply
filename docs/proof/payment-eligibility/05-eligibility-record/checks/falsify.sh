#!/usr/bin/env bash
# Breaks each eligibility record guard in turn, shows that its test fails,
# restores the file, and shows that the test passes again.
# Run from a clean checkout of the application commit:
#   bash docs/proof/payment-eligibility/05-eligibility-record/checks/falsify.sh
# Exit 0 means every mutant was caught and every restore passed.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
git diff --quiet || { echo "The working tree has changes. Run this on a clean checkout."; exit 2; }
export NO_COLOR=1 FORCE_COLOR=0
echo "commit: $(git rev-parse HEAD)"

backend() { bun run --cwd packages/backend vitest run --environment edge-runtime "$@"; }
wms() { bun run --cwd apps/wms vitest run "$@"; }

replace() {
  python3 -I - "$1" "$2" "$3" <<'PY'
import sys
path, old, new = sys.argv[1:]
text = open(path).read()
if text.count(old) != 1:
    sys.exit(f"{path}: expected exactly one match for the mutant")
open(path, "w").write(text.replace(old, new))
PY
}

caught=0
total=0
mutant() {
  local name=$1 file=$2 old=$3 new=$4
  shift 4
  total=$((total + 1))
  echo
  echo "=== Mutant $total: $name"
  echo "file: $file"
  replace "$file" "$old" "$new" || return
  local log
  log=$("$@" 2>&1)
  local broken=$?
  echo "$log" | grep -E "×|FAIL|AssertionError|Expected|Received|^\s*[-+] " | head -30
  echo "mutant exit: $broken (expected non-zero)"
  git checkout -- "$file"
  git diff --exit-code --quiet -- "$file" && echo "restored: git diff --exit-code = 0"
  "$@" > /dev/null 2>&1
  local restored=$?
  echo "restored exit: $restored (expected 0)"
  if [ "$broken" -ne 0 ] && [ "$restored" -eq 0 ]; then caught=$((caught + 1)); fi
}

mutant "orderDetail reads the client's current license instead of the stored copy" \
  packages/backend/convex/fulfillment.ts \
  'eligibility: storefrontOrder?.eligibility ?? null,' \
  'eligibility: storefrontOrder?.eligibility ? { ...storefrontOrder.eligibility, license: (await ctx.db.get(storefrontOrder.clientId!))?.licenses?.[0] } : null,' \
  backend convex/checkoutInvoice.test.ts

mutant "the record keeps the license even when no line needs Rx approval" \
  packages/backend/convex/lib/payment.ts \
  'rx.kind === "approved" && lines.some((line) => needsRx(line.class)) ? recordedLicense(rx.license)' \
  'rx.kind === "approved" ? recordedLicense(rx.license)' \
  backend convex/checkoutInvoice.test.ts

mutant "card checkout (acceptCheckout) writes no record" \
  packages/backend/convex/fulfillment.ts \
  $'      eligibility: eligibilityRecord(lines, buyerRx(client, args.shipping.state, businessDay(at)), {\n        method: "card",\n        shipToState: args.shipping.state,\n        at,\n      }),\n' \
  '' \
  backend convex/checkoutInvoice.test.ts

mutant "invoice checkout (placeInvoiceOrder) writes no record" \
  packages/backend/convex/fulfillment.ts \
  $'      eligibility: eligibilityRecord(lines, rx, { method: plan.method, shipToState: args.shipping.state, at }),\n' \
  '' \
  backend convex/checkoutInvoice.test.ts

mutant "an automatic reorder (prepareRoutineOrder) writes no record" \
  packages/backend/convex/fulfillment.ts \
  'createdAt: at, eligibility,' \
  'createdAt: at,' \
  backend convex/recurring.test.ts

mutant "the WMS panel drops the copied expiry" \
  apps/wms/lib/eligibility.ts \
  'Expires ${calendarDay(license.review.expiresOn, today)}.' \
  'Expires soon.' \
  wms lib/eligibility.test.ts

echo
echo "caught $caught of $total mutants"
[ "$caught" -eq "$total" ]
