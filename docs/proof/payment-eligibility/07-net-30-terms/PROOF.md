# Proof packet: 07-net-30-terms

## Provenance

- **Application commit:** `d9d5bd97ed090f3fa51a84eff7a77beaa8f70413`. No application code changed after it.
- **Branch:** `t3/net-30-terms`, stacked on `t3/eligibility-record` (`bf24085`, PR [#96](https://github.com/Pharoh-Ramses/total-health-supply/pull/96)).
- **Standard:** `docs/agents/proof-review.md`, Tier 1.
- **Date (UTC):** 2026-12-10.
- **Runtime:** Bun with Vitest 3.2.7. Backend suites run real Convex queries and mutations in `convex-test` on the edge runtime. Web and WMS suites run in Node. Formal stock verification runs real Convex mutations across bounded exhaustive BFS (`verify:fulfillment` + `prove_checker.py`). Live checks ran on `bun run dev` (Next.js 16.2.9) against Convex dev `dev:cheerful-crow-480`, driven by Playwright (`playwright-core` + `/usr/bin/chromium`).
- **What was mocked:** Nothing in the Convex `checkoutTerms.test.ts` or `lib/terms.test.ts` suites (clock pinned via `vi.useFakeTimers()`). `apps/web/test/terms-checkout.test.ts` mocks auth/cart/Convex client at the web server-action edge. Live checks used Clerk test accounts with zero mocked backend handlers.
- **Who ran it:** Main implementation lane. All automated checks and falsifications ran cleanly at `d9d5bd97ed090f3fa51a84eff7a77beaa8f70413` with no `convex dev` watcher running.

## Claims

From `GLOSSARY.md` (**Net 30**, **Eligibility record**, **Procurement task**, **Receipt**) and the operator Net 30 decision:

1. **Single editable defaults config.** Standard test defaults — `netDays = 30` and `defaultLimitCents = 500_000` (`$5,000.00`) — live in one pure backend module (`packages/backend/convex/lib/terms.ts`, `NET_30_DEFAULTS`) so terms and limits are easy to adjust later. Staff can enable, edit (credit limit and due window), pause, or revoke Net 30 per approved client in WMS (`client.setCreditTerms`).
2. **Server-enforced Net 30 eligibility.** `checkout.placeTerms` (`internal.fulfillment.placeTermsOrder`) and `placeTermsOrderAction` enforce approved membership, active (non-paused, non-revoked) Net 30 terms, zero past-due unpaid Net 30 invoices, and `unpaidBalance + orderTotal <= creditLimit` inside one atomic Convex mutation. Provider-only lines still enforce per-state Rx approval (`paymentPlan`), restricted/unclassified SKUs are refused, and card checkout never charges Rx lines. Every refused path creates zero storefront orders, zero fulfillment orders, and zero invoices.
3. **Ship-before-paid warehouse release without breaking stock conservation.** Net 30 orders start with `paymentStatus: "unpaid"` and `paymentTerms: { kind: "net_30", netDays, dueDay, dueAt }`, yet release directly into fulfillment (`awaiting_stock` or `ready_to_send`, not `awaiting_payment`), open procurement tasks for unmet stock, accept purchasing `markOrdered` and receiving allocations (`allocateReceived`), and allow `markDispatched` before payment arrives. Ordinary pay-before-ship unpaid orders remain strictly refused by `markDispatched` and `procurement.markOrdered`. Stock conservation and retry/terminal safety hold across both exhaustive scopes (`verify:fulfillment` + `prove_checker.py`).
4. **Credit ledger and eligibility snapshot.** Placing a Net 30 order writes an eligibility record with `method: "terms"` (copying the verified license when any line is `provider_only`), issues an invoice with `dueDay` and `paymentTerms`, and deducts from available credit immediately. Confirming payment (`order.confirmPayment`, before or after dispatch) or cancelling before dispatch (`order.cancel`) restores available credit and reopens Net 30 when a past-due invoice is settled.
5. **Shopper and staff visibility.** Eligible clients see a clear Net 30 choice beside their standard method (Card or pay-before-ship Invoice) showing live available credit and remaining credit after the order; blocked clients (`over_limit`, `past_due`, `paused`, `not_approved`) see a calm explanation and keep their fallback method. Order confirmation, printable invoice, account order detail, invoice email, and WMS client/order/purchasing pages all reflect Net 30 due dates and ship-before-paid wording.

## Behavior map

| Case | Checkout plan (`commerce.checkoutPlan`) | Server mutation (`placeTermsOrder`) | Side effects / Fulfillment |
| --- | --- | --- | --- |
| Approved client, active Net 30, OTC cart within limit | `plan: pay(card)`, `terms: eligible` | Allowed (`NT-…`, `INV-…`) | `storefrontOrder` (`processing`, `source: "terms"`, `eligibility.method: "terms"`, no license); `fulfillmentOrder` (`unpaid`, `paymentTerms`, `ready_to_send` or `awaiting_stock`); issued invoice with `dueDay` |
| Approved client, active Net 30, approved-state Rx cart within limit | `plan: pay(invoice)`, `terms: eligible` | Allowed (`NT-…`, `INV-…`) | Same as above, plus `eligibility.license` copies the verified license for the ship-to state |
| Approved client, active Net 30, mixed cart with unapproved Rx line | `plan: pay(card, removed: [rx])`, `terms: eligible` | Web action submits only payable OTC lines (Rx stays in cart); direct call containing removed Rx line refused (`lines_removed`) | Payable OTC lines placed on Net 30; unapproved Rx line never enters order |
| Approved client, active Net 30, Rx-only cart for unapproved state | `plan: nothing_to_pay`, `terms: eligible` | Refused (`nothing_to_pay`) | None created |
| Approved client, active Net 30, restricted or unclassified SKU in payload | `removed: [not_sold]` | Refused (`lines_removed` / `nothing_to_pay`) | None created |
| Client without Net 30 terms or `revoked` terms | `terms: null` (no Net 30 UI) | Refused (`no_terms`) | None created |
| Client with `paused` Net 30 terms | `terms: paused` (fallback method shown) | Refused (`terms_paused`) | None created |
| Unapproved or declined membership with prior active terms | `terms: not_approved` | Refused (`not_approved`) | None created |
| Unpaid Net 30 balance + order total > credit limit | `terms: eligible` (web shows over-limit fallback notice) | Refused (`over_limit`) | None created |
| Any unpaid non-cancelled Net 30 invoice with `dueDay < today` | `terms: past_due` (fallback method shown) | Refused (`past_due`); reopens after `confirmPayment` | None created while past due |
| Cross-user `attemptKey` replay | — | Refused (`attempt_taken`); same user replay returns first order | No duplicate order or invoice |
| `markDispatched` on unpaid Net 30 order vs ordinary unpaid invoice order | — | Net 30 allowed (`dispatched`, stock consumed once); ordinary unpaid invoice refused (`unpaid`) | `confirmPayment` still succeeds after dispatch and frees credit |

## Receipts

### Automated checks at `d9d5bd97ed090f3fa51a84eff7a77beaa8f70413`

| Claim | Command | Exit | Artifact | Observed result |
| --- | --- | ---: | --- | --- |
| 1, 2, 3, 4, 5 | `bun run --cwd packages/backend vitest run --reporter=verbose --environment edge-runtime convex/lib/terms.test.ts convex/checkoutTerms.test.ts convex/lib/payment.test.ts convex/checkoutInvoice.test.ts convex/memberMail.test.ts` | `0` | [`checks/backend-terms.txt`](checks/backend-terms.txt) | 5 files, 42/42 passed. Verifies `NET_30_DEFAULTS` (`30` days, `$5,000`), `setCreditTerms` validation, OTC and Rx-approved Net 30 placement + eligibility snapshot, `markDispatched` while unpaid (and refusal of ordinary unpaid invoice), `confirmPayment` after dispatch restoring credit, out-of-stock purchasing + receipt allocation while unpaid, cancellation restoring credit, `over_limit` / `past_due` / `no_terms` / `terms_paused` / `not_approved` / `lines_removed` / `nothing_to_pay` / `attempt_taken` refusals, and Net 30 invoice email wording. Note: `checkoutInvoice.test.ts` expectations were strengthened with `terms: null` to assert non-terms shoppers receive no terms object. |
| 2, 5 | `bun run --cwd apps/web vitest run --reporter=verbose test/terms-checkout.test.ts test/invoice-checkout.test.ts test/payment-route.test.ts` | `0` | [`checks/web-terms.txt`](checks/web-terms.txt) | 3 files, 40/40 passed. Verifies `placeTermsOrderAction` submits `checkout.placeTerms`, clears only payable lines on mixed carts with removed Rx lines, refuses `no_terms`/`paused`/`past_due`/`over_limit`/`not_approved`/`nothing_to_pay`/total mismatch before calling Convex, and preserves card-route refusal of Rx carts. |
| 4, 5 | `bun run --cwd apps/wms vitest run --reporter=verbose lib/eligibility.test.ts lib/shipstation-status.test.ts` | `0` | [`checks/wms-terms.txt`](checks/wms-terms.txt) | 2 files, 15/15 passed. Verifies `METHOD_LABELS.terms === "Net 30"` and `shipstationHandoffStatus` reports `"waiting for stock"` / `"ready to send"` for unpaid Net 30 orders released for fulfillment. |
| 3 | `env -u SHIPSTATION_TEST_SCHEDULE bun run --cwd packages/backend verify:fulfillment && bunx tsc --project packages/backend/verification/tsconfig.json --noEmit && env -u SHIPSTATION_TEST_SCHEDULE python3 packages/backend/verification/prove_checker.py` | `0` | [`checks/fulfillment-stock-verify.txt`](checks/fulfillment-stock-verify.txt) | `lifecycle`: 332 states / 984 transitions, `violations: []`. `with-adjustments`: 6,330 states / 9,724 transitions, `violations: []`. Verification `tsc --noEmit` exits 0. `prove_checker.py` detects and restores all 3 stock/retry mutants (`reservation increment`, `checkout replay guard`, `dispatch replay guard`). |
| Regression | `bun run test && bun run typecheck && bun run lint && (cd apps/wms && bunx tsc --noEmit -p .)` | `0` | [`checks/workspace-gates.txt`](checks/workspace-gates.txt) | Backend 464/464, Web 170/170, WMS 223/223, Marketing & Site-routing scripts pass. Typecheck, lint (including `codegen-api.ts --check`), and WMS `tsc` exit 0. |

### Live dev checks at `d9d5bd97ed090f3fa51a84eff7a77beaa8f70413`

Raw Convex dev reads (`storefrontOrders`, `fulfillmentOrders`, `customerInvoices`, `clients`) and Playwright text logs are in [`checks/live-dev-records.txt`](checks/live-dev-records.txt).

| Step | Persona and action | Capture | Observed & stored result |
| --- | --- | --- | --- |
| 1 | Staff (`convex-auth-staff+clerk_test@example.com`) opens test client `j97azmf36p8evq5pzk620wkpx58kqk47` in WMS and enables Net 30 with standard defaults (`$5,000`, `30` days) | [`media/01`](media/01-wms-client-net30-enabled.png) | Client header gains `Net 30` badge; Payment terms panel shows `Net 30 active`, `$5,000.00` credit limit, `$0.00` unpaid balance, `$5,000.00` available credit. |
| 2 | Shopper (`council-tour-checkout-rx+clerk_test@example.com`) adds 1 OTC (`EXE 26040`, `$14.50`) + 1 Rx (`PFI 00409-7332-01`, `$30.55`) and selects TX on `/checkout` | [`media/02`](media/02-shop-checkout-net30.png) | Checkout offers `Net 30 terms` beside `Invoice (pay before shipping)`, showing `$5,000.00` limit, `$5,000.00` available now, `$4,954.95` after this order, and `Invoice total (Net 30) $45.05`. |
| 3 | Shopper clicks **Place Net 30 order** and opens the printable invoice | [`media/03`](media/03-shop-net30-confirmation.png), [`media/04`](media/04-shop-net30-invoice.png) | Order `NT-05C5D65B` (`ks76gp88b07m9jj1dt908f6qtx8kvss8`) and invoice `INV-MKD8SD` (`md729hagghah4hdgngmyqmaxss8ktn7t`) created for `$45.05`, due `January 8, 2027 (Net 30)`. Confirmation and invoice both state the order is being prepared for shipment now. |
| 4 | Staff reloads client page and clicks `NT-05C5D65B` to open WMS order `jh79ejdhyz2xhw8a76fp8gmyfs8ktak2` | [`media/05`](media/05-wms-client-open-balance.png), [`media/06`](media/06-wms-order-net30-unpaid-released.png) | Client panel shows `$45.05` unpaid Net 30 balance, `$4,954.95` available credit, and `OPEN NET 30 INVOICES (1): NT-05C5D65B Due Jan 8, 2027`. Order page shows `unpaid · awaiting stock · Net 30 · Due Jan 8, 2027` (released past `awaiting_payment`!), `ShipStation handoff is waiting for stock`, and `Eligibility` (`Payment method: Net 30`, `Ship-to state: TX`, `1 OTC, 1 Provider only`, copied TX license `CT-TX-1207`). |
| 5 | Staff temporarily lowers client limit to `$1.00`; shopper returns to `/checkout` with `EXE 26040` (`$14.50`) | [`media/07`](media/07-shop-checkout-over-limit-fallback.png) | Checkout displays `"Order exceeds remaining Net 30 credit — This order ($14.50) is above your remaining $0.00 of $1.00 limit. You can still pay for this order by card below."` and falls back to Square card form. |
| 6 | Staff confirms payment on `NT-05C5D65B`, restores `$5,000` limit, and revokes Net 30 to leave dev fixture clean | [`media/08`](media/08-wms-order-net30-paid.png), [`media/09`](media/09-wms-client-balance-restored.png) | Order turns `paid` with audit note `"PR 07 live dev wire verification"`; client unpaid balance drops to `$0.00` and available credit returns to `$5,000.00`; client `creditTerms.status` then set to `revoked` (no dev docs deleted). |

## Falsification

1. **Net 30 guards ([`checks/falsify.sh`](checks/falsify.sh), output in [`checks/terms-falsification.txt`](checks/terms-falsification.txt)).** Caught **6 of 6** mutants at `d9d5bd97ed090f3fa51a84eff7a77beaa8f70413`, restoring each file cleanly (`git diff --exit-code = 0`):

```sh
bash docs/proof/payment-eligibility/07-net-30-terms/checks/falsify.sh
```

   - **Mutant 1:** Remove credit limit check in `checkTermsOrder` → `checkoutTerms.test.ts` and `lib/terms.test.ts` fail (`over_limit` resolves instead of rejecting).
   - **Mutant 2:** Remove past-due pause check in `checkTermsOrder` → `checkoutTerms.test.ts` and `lib/terms.test.ts` fail (`past_due` resolves instead of rejecting).
   - **Mutant 3:** Remove approved membership check in `checkTermsOrder` → `checkoutTerms.test.ts` and `lib/terms.test.ts` fail (`not_approved` resolves instead of rejecting).
   - **Mutant 4:** Bypass `plan.removed.length > 0` check in `placeTermsOrder` → `checkoutTerms.test.ts` fails (unapproved Rx / restricted SKU placed on Net 30).
   - **Mutant 5:** Bypass `!isReleasedForFulfillment(order)` guard in `markDispatched` → `checkoutTerms.test.ts` fails (ordinary pay-before-ship unpaid invoice order dispatches).
   - **Mutant 6:** Bypass `!availability.ok` check in `placeTermsOrderAction` → `apps/web/test/terms-checkout.test.ts` fails (refused states pass through).

2. **Warehouse stock & retry safety (`prove_checker.py`, output in [`checks/fulfillment-stock-verify.txt`](checks/fulfillment-stock-verify.txt)).** Caught **3 of 3** mutants (`reservation increment`, `checkout replay guard`, `dispatch replay guard`) and passed both bounded scopes (`lifecycle` and `with-adjustments`) after restoration.

## Open gates

- **Live ShipStation dispatch of an unpaid Net 30 order (`INCONCLUSIVE`).** Dev products carry 0 stock and we do not add stock on dev (dev holds a real ShipStation API key). Ship-before-paid dispatch (`ready_to_send` → `markDispatched` while `paymentStatus: "unpaid"` → `confirmPayment` after dispatch) is proven by `packages/backend/convex/checkoutTerms.test.ts` and bounded stock conservation (`verify:fulfillment` + `prove_checker.py`), not by a live ShipStation label creation.
- **Live past-due invoice transition (`INCONCLUSIVE`).** Creating a real overdue invoice on dev requires either backdating a live document or waiting 31 days. Calendar past-due transitions (`dueDay < today`), `checkoutPlan` `past_due` status, `placeTermsOrder` `past_due` refusal, and reopening after `confirmPayment` are proven with `vi.useFakeTimers()` in `lib/terms.test.ts` and `checkoutTerms.test.ts`.
- **Automated reminder emails before/after due date (`OUT OF SCOPE / DECISION`).** Slide 38 of the walkthrough deck listed "Reminders before and after the due date" as a planned item. This PR implements invoice-issued Net 30 emails (`memberMail.ts`) and automatic past-due pause enforcement, but does **not** add a scheduled reminder cron yet; decide whether to add a scheduled reminder job as a small follow-up PR or drop reminders for the initial rollout.
- **Live SendGrid email delivery (`INCONCLUSIVE`).** `invoice_issued` mail payload and Net 30 wording are proven in `memberMail.test.ts`; live SendGrid delivery depends on dev/production keys.
- **Credit intake auto-linking (`OUT OF SCOPE`).** Approving a credit application in the marketing intake queue records `{ kind: "approved", limitCents, terms: "net_30" }` on `intakeRequests`, which is not yet linked to a `clients` row; staff currently enable Net 30 directly on the WMS Client page.
- **Human acceptance.** Tier 1 change touching payment, checkout, Rx eligibility, and ship-before-paid warehouse release rules. Requires human review and merge; does not auto-merge.
