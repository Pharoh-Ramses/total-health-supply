# Proof packet: 05-eligibility-record

## Provenance

- **Application commit:** `5dc34e2910cd3923cf472b77184e4f2ed2bd23d8`. No application code changed after it.
- **Live checks ran at:** `fb2915770c791a6b8add45cb10222a510c9bdf65`. The only change from there to the application commit is one added assertion in `packages/backend/convex/checkoutInvoice.test.ts` (`git diff --stat fb29157 5dc34e2`).
- **Branch:** `t3/eligibility-record`, based on `main` at `2d92b5c`.
- **Pull request:** [#96](https://github.com/Pharoh-Ramses/total-health-supply/pull/96)
- **Standard:** `docs/agents/proof-review.md`, Tier 1.
- **Date (UTC):** 2026-12-10.
- **Runtime:** Bun with Vitest 3.2.7. Backend suites run real Convex queries and mutations in `convex-test` on the edge runtime. WMS suites run in Node. Live checks ran on `bun dev` (Next.js 16.2.9) against Convex dev `dev:cheerful-crow-480` and the Square sandbox, driven by Playwright with Chromium 159.
- **What was mocked:** Nothing in the eligibility tests. `recurring.test.ts` fakes the Square HTTP API at `fetch`. Tests pin the clock with `vi.useFakeTimers()`. The live checks used Clerk test accounts and the Square sandbox test card.
- **Who ran it:** The pr05 agent lane. Falsification ran in the lane's own checkout at the application commit, with no `convex dev` watcher running, so no mutant reached dev.

## Claims

From `GLOSSARY.md` (**Eligibility record**) and `.scratch/payment-eligibility/issues/05-eligibility-record.md`:

1. Card checkout (`acceptCheckout`), invoice checkout (`placeInvoiceOrder`), and automatic reorders (`prepareRoutineOrder`) each write an eligibility record in the mutation that writes the storefront order. The record holds the payment method, the ship-to state, each line's SKU code and SKU class, and the time.
2. The record holds a copy of the verified license behind the Rx approval only when a line is provider only. A general-only order from a client with Rx approval stores no license.
3. A later license edit or SKU class change leaves a stored record unchanged. Staff read the record on the WMS order page, and an order placed before this change shows "No eligibility record".
4. `paymentMethodV` in `packages/backend/convex/lib/payment.ts` is the only payment method union. The payment plan, the record, and the web checkout view derive from it.
5. The edits to `fulfillment.ts` and `schema.ts` keep fulfillment stock conservation and retry safety.

## Behavior map

The license rule is the same on every path. The record copies the license when the buyer has Rx approval for the ship-to state and a line is `provider_only`. Otherwise `license` is absent.

| Order path | Record written | `method` | `lines` | `license` |
| --- | --- | --- | --- | --- |
| Card checkout, `checkout.accept` to `acceptCheckout` | Yes, with the storefront order, even when the fulfillment order is held | `card` | Each line by SKU code. A code that matches no SKU is `unclassified` with no `skuId`, as the payment plan reads a missing SKU. | Absent for a general-only cart |
| Invoice checkout, `checkout.placeInvoice` to `placeInvoiceOrder` | Yes, after the payment plan passes, from the same lines and Rx access the plan read | `invoice` | The resolved lines | The verified license for the ship-to state |
| Automatic reorder, `prepareRoutineOrder` | Yes, when the order is prepared | `card` | The resolved lines | Absent, since reorders refuse non-card classes (`rx_requires_invoice`) |
| Refused checkout (route refusal, `not_invoice`, `lines_removed`) | No order, no record | | | |
| Staff manual order, client storefront API order, WooCommerce import | No record, and no Eligibility panel in the WMS | | | |
| Order placed before this change | No record. The WMS panel reads "No eligibility record." | | | |
| Later license edit or SKU class change | The stored record stays as written | unchanged | unchanged | unchanged |

## Receipts

### Automated checks at `5dc34e2`

| Claim | Command | Exit | Artifact | Observed result |
| --- | --- | ---: | --- | --- |
| 1, 2, 3 | `bun run --cwd packages/backend vitest run --reporter=verbose --environment edge-runtime convex/checkoutInvoice.test.ts convex/recurring.test.ts convex/lib/payment.test.ts` | `0` | [`checks/backend-eligibility-record.txt`](checks/backend-eligibility-record.txt) | 3 files, 34/34 passed. The invoice order's record, read through the staff `orderDetail` query, equals `method: "invoice"`, `shipToState: "TX"`, `GLV-NIT-300 otc` and `LIDO-2-50 provider_only`, and license `TX D-1` expiring `2027-06-30`. It stays equal after staff renew the license as `D-2` expiring `2028-01-31` and after `LIDO-2-50` becomes `restricted`. A general-only card order records `card` and `TX` with no license. A card line with an unknown code records `{ sku: "NO-SUCH-SKU", class: "unclassified" }`. A prepared automatic reorder records `card`. An order without a record returns `eligibility: null`. |
| 3 | `bun run --cwd apps/wms vitest run --reporter=verbose lib/eligibility.test.ts` | `0` | [`checks/wms-eligibility-panel.txt`](checks/wms-eligibility-panel.txt) | 4/4 passed. Line counts read "2 OTC, 1 Provider only". The license reads "TX 12345, Dr. Ada. Verified by Sam Lee on Dec 5. Expires Jun 30, 2027." |
| 5 | `bun run --cwd packages/backend verify:fulfillment && bunx tsc --project packages/backend/verification/tsconfig.json --noEmit` | `0` | [`checks/fulfillment-stock-verify.txt`](checks/fulfillment-stock-verify.txt) | `lifecycle` 332 states, `with-adjustments` 6,330 states, `violations: []` in both. |
| 4, regression | `bun run test && bun run typecheck && bun run lint && (cd apps/wms && bunx tsc --noEmit -p .)` | `0` | [`checks/workspace-gates.txt`](checks/workspace-gates.txt) | Backend 446/446, web 161/161, WMS 221/221. Typecheck, lint, and WMS `tsc` exit 0. The web checkout view's `method` type now derives from the plan, so it compiles against the one union. |

### Live checks A and B at `fb29157`

The receipt for every stored value below is [`checks/live-dev-records.txt`](checks/live-dev-records.txt), which holds the `convex data` reads at each step.

| Check | Persona and action | Capture | Stored result |
| --- | --- | --- | --- |
| A, card | Rx buyer `council-tour-checkout-rx+clerk_test@example.com` pays for 1x `EXE 26040` with the Square sandbox card, shipped to TX | [`media/01`](media/01-a-card-checkout-general-only.png), [`media/02`](media/02-a-card-confirmation.png) | `SQ-UUFRXJZY` stores `method: "card"`, `shipToState: "TX"`, one `otc` line, and no license, although the client holds a current TX license. |
| A, invoice | Same buyer places `PFI 00409-7332-01` (Rx), `EXE 26040`, and `05255` by invoice | [`media/03`](media/03-a-invoice-checkout-rx-line.png), [`media/04`](media/04-a-invoice-confirmation.png) | `BT-F4359D0C` stores `method: "invoice"`, `TX`, one `provider_only` and two `otc` lines, and license `TX CT-TX-1207` expiring `2027-12-31`. |
| A, WMS | Staff open both orders in the WMS | [`media/05`](media/05-a-wms-card-order-eligibility.png), [`media/06`](media/06-a-wms-invoice-order-eligibility.png) | Card order: "Card", "TX", "1 OTC", "None". Invoice order: "Invoice", "TX", "2 OTC, 1 Provider only", "TX CT-TX-1207, Dr. Ada Tour. Verified by Former staff on Dec 7. Expires Dec 31, 2027." The panel and the order match. |
| B, change | Staff use **Update expiry…** on the client page to set the TX expiry to 2028-06-30 | [`media/07`](media/07-b-wms-license-expiry-changed.png) | The client's license now expires `2028-06-30`, verified by the staff user. The order's stored license still expires `2027-12-31`, verified by `council-tour-checkout`. |
| B, order page | Staff reopen `BT-F4359D0C` | [`media/08`](media/08-b-wms-invoice-order-after-license-change.png) | The panel still reads "Expires Dec 31, 2027". `media/06` and `media/08` have the same SHA-256. |
| B, restore | Staff set the TX expiry back to 2027-12-31 | [`media/09`](media/09-b-wms-license-expiry-restored.png) | The client's license expires `2027-12-31` again. The two records are unchanged. |
| Older order | Staff open `BT-D135E12C`, placed before this change | [`media/10`](media/10-wms-order-placed-before-records.png) | "No eligibility record. This order was placed before checkout began keeping one." |

## Falsification

[`checks/falsify.sh`](checks/falsify.sh) breaks one guard at a time, runs its test, restores the file, confirms `git diff --exit-code` is 0, and runs the test again. It exits 0 only when every mutant fails and every restore passes. Output at `5dc34e2` is in [`checks/eligibility-falsification.txt`](checks/eligibility-falsification.txt). It caught 6 of 6.

```sh
bash docs/proof/payment-eligibility/05-eligibility-record/checks/falsify.sh
```

1. `orderDetail` reads the client's current license instead of the stored copy. The invoice test fails with license `D-2` expiring `2028-01-31` in place of `D-1` expiring `2027-06-30`. The card test also fails.
2. The record keeps the license when no line needs Rx approval. The general-only card test fails on an unexpected `license`.
3. `acceptCheckout` writes no record. The card test receives `null`, and the unknown-SKU test receives `undefined`.
4. `placeInvoiceOrder` writes no record. The invoice test receives `null`.
5. `prepareRoutineOrder` writes no record. The automatic reorder test receives `undefined`.
6. The WMS panel drops the copied expiry. Both `licenseText` tests fail on "Expires soon."

## Open gates

- **Automatic reorder, live (`INCONCLUSIVE`).** The record on `prepareRoutineOrder` is proven by `recurring.test.ts` only. A live run waits on a plan's schedule and charges a saved sandbox card, so this lane did not run one.
- **Card path timing.** The card route checks the plan before Square charges. `acceptCheckout` builds the record afterwards, from the database in its own transaction. A SKU class or license change in the seconds between the two lands in the record as it stood at `acceptCheckout`. The record then shows the mismatch. It does not hide it.
- **Dev data after check B.** The live client's TX license expires `2027-12-31` again. Each staff verification adds a history entry, so it now has two more entries and names the staff user as verifier. The WMS also scheduled two `rx_approved` emails to the test address. Delivery depends on the dev SendGrid key, which this lane did not check.
- **Verifier name.** The live license was verified by the fixture id `council-tour-checkout`, which is not a staff member, so the panel names "Former staff". A license that a staff member verified shows that person's name, as the client page does.
- **Out of scope.** Staff manual orders and client storefront API orders keep their own payment paths and get no record, as the spec says.
- **Human acceptance.** This is Tier 1 checkout and Rx approval evidence. A person accepts the packet. The PR does not auto-merge.
