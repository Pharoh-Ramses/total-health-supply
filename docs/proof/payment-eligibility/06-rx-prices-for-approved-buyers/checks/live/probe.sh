#!/usr/bin/env bash
# probe.sh <label> <out-dir> [base-url]
# The issue's perf probe: 3 warm-up requests per page, then 20 sequential
# curl time_starttransfer samples on one Rx and one general product page.
set -euo pipefail
label=$1
out=$2
base=${3:-http://localhost:3000}
rx=/products/ceftriaxone-1-g-single-dose-vial-10-box
general=/products/exel-tb-tuberculin-syringes-with-luer-slipcs
mkdir -p "$out"
for path in $rx $general; do
  for _ in 1 2 3; do curl -s -o /dev/null "$base$path"; done
done
for name in rx general; do
  path=$rx
  [ "$name" = general ] && path=$general
  for _ in $(seq 20); do
    curl -s -o /dev/null -w '%{http_code} %{time_starttransfer}\n' "$base$path"
  done > "$out/$label-$name.txt"
done
python3 - "$out" "$label" <<'EOF'
import statistics, sys
out, label = sys.argv[1], sys.argv[2]
for name in ("rx", "general"):
    rows = [line.split() for line in open(f"{out}/{label}-{name}.txt")]
    codes = sorted({code for code, _ in rows})
    ms = sorted(float(t) * 1000 for _, t in rows)
    p50 = statistics.median(ms)
    p90 = ms[int(0.9 * len(ms)) - 1]
    print(f"{label:>8} {name:>7} n={len(ms)} http={','.join(codes)} p50={p50:.1f}ms p90={p90:.1f}ms min={ms[0]:.1f}ms max={ms[-1]:.1f}ms")
EOF
