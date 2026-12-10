#!/usr/bin/env bash
# leak.sh <label> <out-dir> [base-url]
# Fetches the signed-out HTML of one Rx and one general product page, as curl
# sees it, and counts that product's price strings and JSON-LD offers.
set -euo pipefail
label=$1
out=$2
base=${3:-http://localhost:3000}
mkdir -p "$out"
curl -s "$base/products/ceftriaxone-1-g-single-dose-vial-10-box" > "$out/$label-rx.html"
curl -s "$base/products/exel-tb-tuberculin-syringes-with-luer-slipcs" > "$out/$label-general.html"
count() { grep -o -F -- "$1" "$2" | wc -l | tr -d ' '; }
for name in rx general; do
  file="$out/$label-$name.html"
  if [ "$name" = rx ]; then price=25.4; shown='$25.40'; else price=14.5; shown='$14.50'; fi
  printf '%-8s %-7s bytes=%s "%s"=%s "%s"=%s "offers"=%s "Add to cart"=%s "Rx: licensed practitioners only"=%s "Prescription access"=%s\n' \
    "$label" "$name" "$(wc -c < "$file" | tr -d ' ')" \
    "$price" "$(count "$price" "$file")" "$shown" "$(count "$shown" "$file")" \
    "$(count '"offers"' "$file")" "$(count 'Add to cart' "$file")" \
    "$(count 'Rx: licensed practitioners only' "$file")" "$(count 'Prescription access' "$file")"
done
