#!/usr/bin/env bash
# Breaks each Net 30 payment/eligibility/fulfillment guard in turn, proves its
# test fails, restores the file, and proves the test passes again.
# Run from a clean checkout of the application commit:
#   bash docs/proof/payment-eligibility/07-net-30-terms/checks/falsify.sh
# Exit 0 means every mutant was caught and every restore passed.
set -uo pipefail
cd "$(git rev-parse --show-toplevel)"
git diff --quiet || { echo "The working tree has changes. Run this on a clean checkout."; exit 2; }
export NO_COLOR=1 FORCE_COLOR=0
echo "commit: $(git rev-parse HEAD)"

backend() { bun run --cwd packages/backend vitest run --environment edge-runtime "$@"; }
web() { bun run --cwd apps/web vitest run "$@"; }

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
  echo "$log" | grep -E "×|FAIL|AssertionError|Expected|Received|^\s*[-+] " | head -25
  echo "mutant exit: $broken (expected non-zero)"
  git checkout -- "$file"
  git diff --exit-code --quiet -- "$file" && echo "restored: git diff --exit-code = 0"
  "$@" > /dev/null 2>&1
  local restored=$?
  echo "restored exit: $restored (expected 0)"
  if [ "$broken" -ne 0 ] && [ "$restored" -eq 0 ]; then caught=$((caught + 1)); fi
}

mutant "credit limit check removed in checkTermsOrder" \
  packages/backend/convex/lib/terms.ts \
  'if (usedCents + input.orderTotalCents > creditTerms.limitCents) {' \
  'if (false) {' \
  backend convex/checkoutTerms.test.ts convex/lib/terms.test.ts

mutant "past-due pause check removed in checkTermsOrder" \
  packages/backend/convex/lib/terms.ts \
  'if (input.pastDueCount > 0) {' \
  'if (false) {' \
  backend convex/checkoutTerms.test.ts convex/lib/terms.test.ts

mutant "approved membership check removed in checkTermsOrder" \
  packages/backend/convex/lib/terms.ts \
  'if (!input.membershipApproved) {' \
  'if (false) {' \
  backend convex/checkoutTerms.test.ts convex/lib/terms.test.ts

mutant "removed-lines (Rx/restricted) check bypassed in placeTermsOrder" \
  packages/backend/convex/fulfillment.ts \
  $'    if (plan.removed.length > 0) {\n      refuse("lines_removed", "Some products in your cart can\'t be ordered. Review your order and try again.");\n    }' \
  $'    if (false) {\n      refuse("lines_removed", "Some products in your cart can\'t be ordered. Review your order and try again.");\n    }' \
  backend convex/checkoutTerms.test.ts

mutant "markDispatched unpaid gate bypassed for pay-before-ship orders" \
  packages/backend/convex/fulfillment.ts \
  '    if (!isReleasedForFulfillment(order))' \
  '    if (false)' \
  backend convex/checkoutTerms.test.ts

mutant "web server action Net 30 availability check bypassed" \
  apps/web/app/actions/checkout.ts \
  '  if (!availability.ok) {' \
  '  if (false) {' \
  web test/terms-checkout.test.ts

echo
echo "caught $caught of $total mutants"
[ "$caught" -eq "$total" ]
