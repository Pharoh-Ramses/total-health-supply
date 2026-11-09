#!/usr/bin/env python3
"""Break the real handlers, require counterexamples, then restore their bytes."""
import json
import os
from pathlib import Path
import signal
import subprocess
import tempfile

BACKEND = Path(__file__).resolve().parents[1]
MUTANTS = [
    ("reservation increment", "convex/lib/stock.ts", "reserved: level.reserved + effect.quantity", "reserved: level.reserved", "stock-conservation"),
    ("checkout replay guard", "convex/fulfillment.ts", "    if (existing) return checkoutResult(existing);", "", "retry-terminal-safety"),
    ("dispatch replay guard", "convex/fulfillment.ts", '    if (order.status === "shipped")\n      return { kind: "already_dispatched" as const };', "", "retry-terminal-safety"),
]

def check(expected=None, full=False):
    command = ["bun", "run", "verify:fulfillment"]
    if not full:
        command += ["-t", "fulfillment lifecycle"]
    env = dict(os.environ)
    env.pop("SHIPSTATION_TEST_SCHEDULE", None)
    run = subprocess.run(command, cwd=BACKEND, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=180)
    print(run.stdout, flush=True)
    summaries = [json.loads(line) for line in run.stdout.splitlines() if line.startswith('{"scope":')]
    if not summaries:
        raise RuntimeError("The checker did not produce a scope result.")
    if expected:
        if run.returncode == 0 or not any(expected in row["violations"] for row in summaries):
            raise RuntimeError(f"Missing counterexample for {expected}")
    elif run.returncode != 0 or any(row["violations"] for row in summaries):
        raise RuntimeError("The restored checker must pass every requested scope.")

def terminate(signum, frame):
    raise SystemExit(f"Signal {signum}; restoring source")

def main():
    signal.signal(signal.SIGTERM, terminate)
    check()
    for name, relative, old, new, property_name in MUTANTS:
        source = BACKEND / relative
        original = source.read_bytes()
        if original.count(old.encode()) != 1:
            raise RuntimeError(f"Mutation no longer matches {relative}")
        changed = original.replace(old.encode(), new.encode(), 1)
        with tempfile.TemporaryDirectory(prefix="ths-checker-") as scratch:
            backup = Path(scratch) / source.name
            backup.write_bytes(original)
            print(f"Scratch mutation {name}; backup {backup}", flush=True)
            source.write_bytes(changed)
            try:
                check(expected=property_name)
            finally:
                if source.read_bytes() != changed:
                    recovery = source.with_name(source.name + ".verification-original")
                    recovery.write_bytes(original)
                    raise RuntimeError(f"Concurrent source edit; original saved at {recovery}")
                source.write_bytes(original)
            print(f"Detected and restored {name}", flush=True)
    check(full=True)
    print("All mutations detected. Source restored; both bounded scopes pass.")

if __name__ == "__main__":
    main()
