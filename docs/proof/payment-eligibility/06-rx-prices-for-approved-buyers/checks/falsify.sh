#!/usr/bin/env bash
# Breaks each Rx price guard in turn, runs the test that should catch it, and
# restores the file. Run from the repository root on a clean checkout:
#   bash docs/proof/payment-eligibility/06-rx-prices-for-approved-buyers/checks/falsify.sh
# Exits nonzero when a mutant survives or the tree is not clean afterwards.
set -uo pipefail
git diff --quiet || { echo "working tree is not clean"; exit 2; }

survived=0
mutant() {
  local name=$1 file=$2 old=$3 new=$4
  shift 4
  python3 - "$file" "$old" "$new" <<'EOF'
import sys
path, old, new = sys.argv[1:]
text = open(path).read()
assert text.count(old) == 1, f"{path}: guard text not found once"
open(path, "w").write(text.replace(old, new))
EOF
  echo "=== $name"
  echo "--- mutate $file"
  git diff -U0 -- "$file" | sed -n '5,$p'
  local output
  output=$("$@" 2>&1)
  local status=$?
  echo "$output" | grep -E "✓|×|FAIL|AssertionError|expected|Tests |Test Files" | head -20
  git checkout -q -- "$file"
  if [ "$status" -eq 0 ]; then
    echo "SURVIVED: tests passed with the guard removed"
    survived=1
  else
    echo "KILLED: exit $status"
  fi
  echo
}

web() { (cd apps/web && bunx vitest run test/rx-prices.test.ts); }
backend() { (cd packages/backend && bunx vitest run --environment edge-runtime convex/rxAccess.test.ts); }

mutant "public reads keep Rx prices" apps/web/lib/catalog/rx-price.ts \
  'if (!isRxProduct(product)) return product;' 'return product;' web
mutant "JSON-LD offers an Rx product" apps/web/lib/seo/json-ld.ts \
  'offers: isRxProduct(input) ? undefined : offers,' 'offers,' web
mutant "cart action skips the Rx check" apps/web/app/actions/cart.ts \
  'return products.some(isRxProduct) && !(await shopperHasRxApproval());' 'return false;' web
mutant "member route skips Rx approval" apps/web/lib/catalog/rx-access.ts \
  'if (slugs.length === 0 || !(await shopperHasRxApproval())) return {};' 'if (slugs.length === 0) return {};' web
mutant "rxAccess ignores the membership" packages/backend/convex/commerce.ts \
  'const access = buyerRx(client, null, businessDay(Date.now()));' 'const access = buyerRx(client && { ...client, membership: { status: "approved", approvedAt: 0, basis: "staff" } }, null, businessDay(Date.now()));' backend

if git diff --quiet; then echo "tree restored: git diff --exit-code = 0"; else echo "tree NOT restored"; survived=1; fi
exit $survived
