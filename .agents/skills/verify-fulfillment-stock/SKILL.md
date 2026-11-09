---
name: verify-fulfillment-stock
description: Check bounded warehouse stock conservation and terminal retry safety when changing checkout acceptance, dispatch, cancellation, physical counts, or their Convex schema and listing writes.
---

# Verify fulfillment stock

Open fulfillment lines must retain their reserved units. Checkout, dispatch, and cancellation retries must not allocate, consume, or release stock twice.

## Run the check

From the repository root:

```sh
bun run --cwd packages/backend verify:fulfillment
bunx tsc --project packages/backend/verification/tsconfig.json --noEmit
```

Run the source-mutation proof only when no editor or backend test process is changing the covered source:

```sh
python3 packages/backend/verification/prove_checker.py
```

The proof requires a green lifecycle baseline, removes the reservation increment, checkout replay guard, and dispatch replay guard one at a time, requires a corresponding counterexample, restores exact source bytes in `finally`, then requires both scopes to pass. It prints each backup path. After a hard kill, inspect the latest backup before continuing. Concurrent source edits preserve the original in a `.verification-original` file and stop the proof.

If dependencies are missing, use `bun install --frozen-lockfile`. Unset `SHIPSTATION_TEST_SCHEDULE`. The checker refuses to run with that variable set to `1`.

## Interpret the result

Both scopes must now pass. The former reserved-stock clamp finding is fixed by rejecting counts below reserved units. Do not preserve that old bug as an expected failure. See [findings and limits](../../../packages/backend/verification/FINDINGS.md).

`stock-conservation` checks requested line counts and ship/procure splits, reserved units on open lines, and on-hand against the movement ledger. Legacy `skus.qbOnHand` must remain unchanged because warehouse free stock now governs allocation. It is not another allocation balance.

`retry-terminal-safety` checks stable checkout return identity and every stored field in the covered business tables on retries. Shipped orders cannot be cancelled, cancelled orders cannot dispatch, and rejected mutations leave no writes.

A failure reports initial quantities and a shortest trace within the explored bound. Replay it against the real handlers. If the actual operation violates the promise, report a product bug. If fixtures, enabled actions, or the oracle omit intentional new behavior, update the check from the source. Do not weaken reservation or terminal-state promises to get green. Unexpected exceptions are infrastructure failures, not expected business rejections.

## Bounds and assumptions

The checker runs actual Convex handlers with convex-test, not an unbounded proof or a separate model. It explores every enabled operation through four mutation calls in ten initial scenarios, using breadth-first search and state deduplication. Paths stop at the first invariant violation.

Each scenario has one product, MAIN, one active THS storefront/client, and payment references A and B. Initial on-hand is 1 or 2. Legacy QuickBooks quantities span zero through initial on-hand. A requests one unit or two duplicate unit lines. B requests one unit. Checkout is paid. Enabled actions are checkout acceptance, explicit staff dispatch, and cancellation for either reference. The adjustment scope also permits physical counts 0, 1, and 2.

Every modeled mutation is atomic. This assumes Convex transaction isolation in deployment. Time and scheduled provider actions are frozen. Canonicalization renames generated IDs and removes creation times while preserving other fields and references. Embedded IDs in operation keys remain distinct, which retains extra states rather than pruning them.

This does not test live optimistic retries, deployment auth, HTTP delivery, worker leases, vendor receipts, unpaid payment transitions, multiple products/locations, longer schedules, or eventual fulfillment. Separate handler tests cover receipts, correction identities, payment gates, queue totals, company-bound QuickBooks delivery, ShipStation ambiguity, and label versus dispatch behavior. Listing writes execute inside the modeled mutations, but this checker does not prove storefront correctness.

## Source synchronization

Last checked product-source commit is `1f995aa`. The verification update follows it in a separate commit. No later product change is covered by that stamp unless explicitly rechecked.

| Source under packages/backend/convex | Covered behavior |
| --- | --- |
| fulfillment.ts | acceptCheckout, insert/allocation, markDispatched, cancel, and called payment/queue helpers |
| inventory.ts | setCount and its QuickBooks delivery enqueue |
| lib/stock.ts | fold, MAIN lookup, level/movement writes, low-stock counters, listing projection |
| lib/orderFlow.ts, lib/orders.ts | line quantities, reservations, payment application, readiness and queue updates |
| lib/qboJobs.ts, lib/shipstationJobs.ts, lib/queues.ts | atomic job and counter writes; external delivery actions do not execute |
| lib/listings.ts, schema.ts, generated runtime | table shapes, projections and Convex invocation |

Diff these files from the checked commit, including uncommitted edits, before trusting a prior result. Review fixture assumptions, expected refusals, state keys and each atomic step whenever the covered handlers move or change. Do not stamp HEAD over uncommitted product changes. Rerun the checker and its mutation proof when changing verification. Use maintain-formal-verification-skill to recover drift after unchecked merges.
