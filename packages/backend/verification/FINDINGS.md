# Fulfillment verification findings

The former count-correction finding is fixed. The stock fold refuses a count below reserved units instead of clamping reservations and stranding order lines. Zero on-hand remains valid when nothing is reserved.

The updated checker invokes the real paid checkout, dispatch, cancellation, and count-correction handlers. It preserves stock conservation, line quantity conservation, terminal retry safety, rejected-write rollback, and stable checkout identity. Legacy QuickBooks quantities must remain unchanged because warehouse free stock now governs allocation.

The test fixture has one product, MAIN, one THS storefront/client, and two payment IDs. Initial on-hand is 1 or 2. Legacy QuickBooks quantities span zero through initial stock. One order has one or two duplicate unit lines. The explorer checks every enabled action through four calls, including counts of 0, 1 and 2 in the adjustment scope. It freezes time and scheduled background work. It canonicalizes generated IDs and creation times, preserving other fields and row order. Embedded operation-key IDs are retained, which can retain extra equivalent states rather than dropping paths.

The modeled mutations execute atomically through convex-test. Convex deployment isolation, live contention, background delivery, receipt allocation, multi-SKU and multi-location behavior, longer sequences, and real provider calls are outside this bound. Receipt and integration cases have separate handler tests. The checker does not establish eventual delivery or production readiness.

The source-mutation proof removes the reserve increment, checkout replay guard, and dispatch replay guard one at a time. Each must produce a counterexample for the corresponding property. Restored source must pass both scopes. Run it without a concurrent product editor or backend test process.

The original untracked checker and finding in the user's root checkout were left untouched. This worktree contains its updated successor.
