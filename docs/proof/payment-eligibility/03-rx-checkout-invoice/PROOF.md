# Proof packet: 03-rx-checkout-invoice

## Provenance

- **Application commit:** `60f743f310428b080f8903d21f4fe9299009d6e5` (no edits to application code after this commit)
- **Branch:** `t3/rx-checkout-invoice` (stacked on PR #90 `t3/membership-rx-approval` at `58e589614a09234e0a00a7f6c9a5e6357d32c9fb`)
- **Pull request:** [#93](https://github.com/Pharoh-Ramses/total-health-supply/pull/93)
- **Standard:** `docs/agents/proof-review.md` (Tier 1)
- **Date (UTC):** `2026-12-08`
- **Runtime:** Bun + Vitest 3.2.7 (`convex-test` edge-runtime for backend, Node for web and WMS), Python 3 (`prove_checker.py`), live `bun dev` (Next.js 16.2.9) against Convex dev (`dev:cheerful-crow-480`) and Square sandbox
- **What was mocked:**
  - Backend suites (`payment.test.ts`, `checkoutInvoice.test.ts`, `recurring.test.ts`, `memberMail.test.ts`, `verify:fulfillment`) run real Convex queries and mutations in `convex-test` edge-runtime without mocking domain logic (dates pinned with `vi.useFakeTimers()` for expiry checks).
  - Web route and server-action suites (`payment-route.test.ts`, `invoice-checkout.test.ts`, `checkout-pricing.test.ts`) mock only external edges: Clerk auth, cart cookie store, catalog lookup, Convex shopper client / command transport, Square SDK (`payments.create`), and `recordSquareOrder`.
  - Live browser captures ran against real Next.js, real Convex dev (`dev:cheerful-crow-480`), and the Square sandbox using Clerk test accounts (`+clerk_test@example.com`) and the Square sandbox test card.
- **Who ran it:** Agent (automated checks and falsifications captured on `60f743f310428b080f8903d21f4fe9299009d6e5`; live checkout tour captured on `2f17fca` and re-verified end-to-end through the live `Place order` and Square card buttons at `60f743f` after `STOREFRONT_COMMAND_BEARER` was set on dev).

## Claims

From [ADR 0006](../../../adr/0006-payment-method-follows-the-strictest-sku-class.md) and `.scratch/payment-eligibility/issues/03-rx-carts-pay-by-invoice.md`:

1. A single pure table (`METHOD_BY_CLASS` in `packages/backend/convex/lib/payment.ts`) and `paymentPlan` assign one payment method per cart from the strictest sellable SKU class: `otc` pays by `card`, `provider_only` pays by `invoice` (pay later, bank transfer) only when the client has Rx approval for the ship-to state on an approved membership, and `unclassified` is never sold (`not_sold`).
2. Lines the client may not order are removed from the plan with a specific reason (`no_license`, `not_approved`, `expired`, `other_state`, or `not_sold`), remain in the shopper's cart, and are excluded from the payable total; any remaining `otc` lines pay by card.
3. Both checkout server boundaries enforce the plan independently: `POST /api/checkout/square/payment` refuses non-card plans (`400 not_charged`), mismatched totals (`409 not_charged`), and unavailable plans (`503 not_charged`) before calling `payments.create`, while `internal.fulfillment.placeInvoiceOrder` atomically creates one storefront order, one unpaid pay-later fulfillment order, and one issued invoice, enforces idempotency and ownership on `attemptKey`, and refuses non-invoice or removed-line plans without creating records.
4. `provider_only` SKUs are priced one-time only and automatic reorders that hold a non-card SKU stop with `rx_requires_invoice` without charging a saved card.
5. Edits to `packages/backend/convex/fulfillment.ts` and `schema.ts` preserve bounded warehouse stock conservation and terminal retry safety across both verification scopes.

## Behavior map

| SKU class (`METHOD_BY_CLASS`) | Client Rx approval for ship-to state | `paymentPlan` outcome | `POST /api/checkout/square/payment` | `fulfillment.placeInvoiceOrder` | Automatic reorder |
| --- | --- | --- | --- | --- | --- |
| `otc` only (`card`) | Any (including none) | `pay`, method `card`, `removed: []` | Allowed (`200`, charges exact `payable.subtotalCents`) | Refused (`not_invoice`, creates nothing) | Allowed |
| `provider_only` + `otc` (`invoice`) | Approved membership + verified, current license for ship-to state | `pay`, method `invoice`, `removed: []` | Refused before charge (`400 not_charged`, `payments.create` calls = `0`) | Allowed (1 storefront order, 1 unpaid fulfillment order, 1 issued invoice; repeat same `attemptKey` returns same order; different user rejected `attempt_taken`) | Refused (`rx_requires_invoice`) |
| `provider_only` only (`invoice`) | Approved membership + verified, current license for ship-to state | `pay`, method `invoice`, `removed: []` | Refused before charge (`400 not_charged`, `payments.create` calls = `0`) | Allowed (same atomic writes as above) | Refused (`rx_requires_invoice`) |
| `provider_only` + `otc` | Denied (`no_license`, `not_approved`, `expired`, or `other_state`) | `pay`, method `card`, `provider_only` in `removed` with reason | Allowed for `otc` total only (`409 not_charged` if full cart total posted); removed `provider_only` line stays in cart | Refused (`not_invoice`, creates nothing) | Refused (`rx_requires_invoice`) |
| `provider_only` only | Denied (`no_license`, `not_approved`, `expired`, or `other_state`) | `nothing_to_pay`, all lines in `removed` | Refused before charge (`400 not_charged`, `payments.create` calls = `0`) | Refused (`not_invoice`, creates nothing) | Refused (`rx_requires_invoice`) |
| Any cart containing `unclassified` (`null`) | Any | `unclassified` line in `removed` with reason `not_sold` | `unclassified` line never charged (`409` if included in `amountCents`; `400` if nothing left) | Refused (`lines_removed` or `not_invoice`, creates nothing) | Refused |
| Any cart when `checkoutPlan` fails to load | Any | Throws `CheckoutPlanUnavailable` | Refused before charge (`503 not_charged`, `payments.create` calls = `0`) | Not reached (`placeInvoiceOrderAction` returns `not_placed`) | Not run |

## Receipts

### Automated checks (commit `60f743f310428b080f8903d21f4fe9299009d6e5`)

| Claim | Command | Exit | Artifact | Observed result |
| --- | --- | ---: | --- | --- |
| 1, 2, 3, 4 — `paymentPlan`, `placeInvoiceOrder` (atomic order + unpaid fulfillment + issued invoice, idempotent replay, `attempt_taken`, `not_invoice` / `lines_removed` refusals), `recurring` (`rx_requires_invoice`), `invoice_issued` email | `bun run --cwd packages/backend vitest run --reporter=verbose --environment edge-runtime convex/lib/payment.test.ts convex/checkoutInvoice.test.ts convex/recurring.test.ts convex/memberMail.test.ts` | `0` | [`checks/backend-payment-and-invoice.txt`](checks/backend-payment-and-invoice.txt) | 4 files, **36/36 passed**. Confirms `BT-*` storefront order (`status: "pending"`, `total: 54.7`, `paymentMethodTitle: "Invoice, bank transfer"`), unpaid fulfillment order (`shipToState: "TX"`, `shipQty` reserved `[2, 1]`), 1 issued `INV-*` invoice (`total: 54.7`), replay returns identical order with 0 duplicates, cross-user `attempt_taken` leaves 1 order, refused card/unapproved/unclassified calls leave 0 orders and 0 invoices, and `confirmPayment` moves order to `paid` / `processing`. |
| 2, 3, 4 — Square route refusals before `payments.create`, `placeInvoiceOrderAction` server action, Rx one-time pricing | `bun run --cwd apps/web vitest run --reporter=verbose test/payment-route.test.ts test/invoice-checkout.test.ts test/checkout-pricing.test.ts` | `0` | [`checks/web-checkout-and-route.txt`](checks/web-checkout-and-route.txt) | 3 files, **43/43 passed**. Confirms `deps.charge` call count = `0` on `invoice` plan (`400 not_charged`), `nothing_to_pay` (`400 not_charged`), total mismatch (`409 not_charged`), and plan load failure (`503 not_charged`); mixed cart with removed Rx line charges only `otc` (`2000` cents) and clears only `otc` from cart. |
| 3 — WMS invoice order display & test suite | `bun run --cwd apps/wms vitest run --reporter=verbose` | `0` | [`checks/wms-suite.txt`](checks/wms-suite.txt) | 21 files, **206/206 passed**. |
| 5 — Bounded exhaustive fulfillment stock conservation and terminal retry safety | `bun run --cwd packages/backend verify:fulfillment && bunx tsc --project packages/backend/verification/tsconfig.json --noEmit` | `0` | [`checks/fulfillment-stock-verify.txt`](checks/fulfillment-stock-verify.txt) | `lifecycle`: 10 scenarios, 332 states, 984 transitions, `violations: []`. `with-adjustments`: 10 scenarios, 6,330 states, 9,724 transitions, `violations: []`. Verification `tsc`: exit `0`. |
| Full workspace regression, typecheck, and lint | `bun run --cwd packages/backend test && bun run --cwd apps/web test && bun run typecheck && (cd apps/wms && bunx tsc --noEmit) && bun run lint` | `0` | [`checks/workspace-gates.txt`](checks/workspace-gates.txt) | Backend 39 files (**438/438**), web 17 files (**157/157**), WMS 21 files (**206/206**), root `typecheck` exit `0`, WMS `tsc --noEmit` exit `0`, `lint` exit `0`. |
| Latency budget (+100 ms p50 before `payments.create`) | 20 timed runs of a 10-line cart checkout route pre-charge path (`baseline` vs commit `65d08b5` parallel token fetch) | `0` | Reported in PR #93 (`65d08b5`) | p50 `141.5 ms` -> `195.2 ms` (`+54 ms`, within `+100 ms` budget). |

### Live shop, WMS, and email captures (`dev:cheerful-crow-480`, Square sandbox, 1440x900 light)

Test accounts created on dev without deleting existing data:
- **Rx buyer**: `council-tour-checkout-rx+clerk_test@example.com` (`Council Tour Checkout Rx Practice`, approved membership, verified TX license `CT-TX-1207`, expires `2027-12-31`).
- **No-Rx buyer**: `council-tour-checkout-norx+clerk_test@example.com` (`Council Tour Checkout General Practice`, approved membership, no Rx approval).
- **Staff**: `convex-auth-staff+clerk_test@example.com` (WMS admin org).

| Scenario & persona | Action | Capture | Observed state / stored result |
| --- | --- | --- | --- |
| Case 1 — General supplies only (No-Rx buyer) | Cart with 2x syringe (`EXE 26040`) + 1x Buddy Loops (`P1003-5`), TX ship-to | [`media/01-case1-general-checkout-card.png`](media/01-case1-general-checkout-card.png) | Square card form shown, `Pay $44.03`, `Due today $44.03`. Live sandbox charge succeeded (`SQ-WCB89DZY`, Square payment `srjKZjIoNTVRZinmmZNgwWcB89dZY`). |
| Case 2 — Mixed cart, approved for TX (Rx buyer) | Cart with 2x Ceftriaxone (`APO 60505614804`, `provider_only`) + 1x syringe (`EXE 26040`), TX ship-to | [`media/02-case2-mixed-approved-checkout-invoice.png`](media/02-case2-mixed-approved-checkout-invoice.png) | Shows `Pay by invoice` with 3 steps, no card form, `Place order` button, `Invoice total $65.30`, approved-for-Texas footnote. |
| Case 2 — Live `Place order` result (Rx buyer) | Click `Place order` on live web UI with `STOREFRONT_COMMAND_BEARER` set on dev | [`media/03-case2-mixed-approved-confirmation-live.png`](media/03-case2-mixed-approved-confirmation-live.png) | Confirmation shows `Order placed`, `BT-444EDAF5`, invoice `INV-FGRZF2`, `$39.90` due on receipt, `"Nothing was charged to a card"`, Cart badge cleared to `0`. |
| Case 2 — Mixed cart, no Rx approval (No-Rx buyer) | Same mixed cart, TX ship-to | [`media/04-case2-mixed-not-approved-checkout.png`](media/04-case2-mixed-not-approved-checkout.png) | Ceftriaxone moved under `NOT IN THIS ORDER` (`Needs prescription approval`, struck `$50.80`), `Request prescription access` link, Square card form for `Pay $14.50` (syringe only). |
| Case 2 — Live mixed card checkout result (No-Rx buyer, commit `60f743f`) | Submit Square sandbox card for the allowed `otc` line | [`media/05-case2-mixed-not-approved-card-success-live.png`](media/05-case2-mixed-not-approved-card-success-live.png) | `Payment received`, order `SQ-ZIQTMFZY` (`2mquklf06xYxiNs78iQY0ZiqtMfZY`), banner `"1 product was not part of this order and is still in your cart. See why in your cart."`, Cart badge `1` (Rx line kept in cart). |
| Case 3 — Rx-only cart, approved for TX (Rx buyer) | Cart with Ceftriaxone + Ampicillin (`provider_only`), TX ship-to | [`media/06-case3-rx-only-approved-checkout.png`](media/06-case3-rx-only-approved-checkout.png) | `Pay by invoice`, `Invoice total $97.40`, `Place order`, no card form. |
| Case 3 — Rx-only cart, no approval (No-Rx buyer) | Same Rx-only cart, TX ship-to | [`media/07-case3-rx-only-not-approved-checkout.png`](media/07-case3-rx-only-not-approved-checkout.png) | `Prescription approval needed`, both SKUs under `NOT IN THIS ORDER`, `Due today $0.00`, cart saved, no card form or submit button. |
| Ship-to state change to unapproved state (Rx buyer) | Change shipping state from TX to OK on mixed cart | [`media/08-shipto-changed-to-unapproved-state.png`](media/08-shipto-changed-to-unapproved-state.png) | Plan updates live: Ceftriaxone excluded (`Needs prescription approval for OK`, `"Your practice is approved for Texas"`, `Request access for Oklahoma`), remaining syringe pays by card `Pay $14.50`. |
| WMS invoice order awaiting bank transfer (Staff) | Open invoice order `BT-5F42B7E4` before payment confirmation | [`media/09-wms-invoice-order-unpaid.png`](media/09-wms-invoice-order-unpaid.png) | Header reads `THS website · unpaid · awaiting payment · Invoice, bank transfer · Invoice INV-9XEFAJ issued`; 2x Ceftriaxone + 1x syringe (`$65.30`); `Confirm payment received` box prompts for transfer reference. |
| WMS invoice order after staff payment confirmation (Staff) | Click `Confirm paid` with note `"bank transfer test"` | [`media/10-wms-invoice-order-paid.png`](media/10-wms-invoice-order-paid.png) | Header updates to `THS website · paid · awaiting stock · Invoice, bank transfer · Invoice INV-9XEFAJ issued`; audit banner `"Payment confirmed with your audit note."` |
| Buyer printable invoice (Rx buyer) | Open `/account/orders/<id>/invoice` for `BT-5F42B7E4` | [`media/11-account-invoice.png`](media/11-account-invoice.png) | `Invoice INV-9XEFAJ`, status `Awaiting bank transfer, due on receipt`, line items and `Order total $65.30` match cart. |
| `invoice_issued` email template (Rx buyer) | Render `buildMemberMail` output for `INV-9XEFAJ` / `BT-5F42B7E4` | [`media/12-invoice-email.png`](media/12-invoice-email.png) | Subject `Invoice INV-9XEFAJ for order BT-5F42B7E4`, line items, `$65.30` due on receipt, payment reference `INV-9XEFAJ`, placeholder bank-transfer notice when `BANK_TRANSFER_INSTRUCTIONS` is unset. |

## Falsification

Every critical guard was broken one at a time in an isolated detached worktree at `60f743f310428b080f8903d21f4fe9299009d6e5` (so the running `convex dev` watcher never saw a mutant), confirmed to fail with non-zero exit code on the exact expected assertion, restored byte-for-byte (`git diff --exit-code` = `0`), and confirmed green again.

1. **Payment plan and server-boundary checkout guards** — [`checks/payment-guard-falsification.txt`](checks/payment-guard-falsification.txt)
   - *Mutant 1 (`packages/backend/convex/lib/payment.ts`):* Change `METHOD_BY_CLASS.provider_only` from `"invoice"` to `"card"`.
     - Result: `payment.test.ts` **FAILED** (exit `1`, 2/8 failed: mixed and Rx-only approved carts received `method: "card"` instead of `"invoice"`). Restored -> exit `0` (8/8 passed).
   - *Mutant 2 (`apps/web/app/api/checkout/square/payment/route.ts`):* Bypass `if (view.method !== "card")`.
     - Result: `payment-route.test.ts` **FAILED** (exit `1`, 2/25 failed: invoice cart returned `200` and invoked `payments.create` instead of `400 not_charged`; `nothing_to_pay` returned `409` instead of `400`). Restored -> exit `0` (25/25 passed).
   - *Mutant 3 (`packages/backend/convex/fulfillment.ts`):* Bypass `if (plan.kind !== "pay" || plan.method !== "invoice")` inside `placeInvoiceOrder`.
     - Result: `checkoutInvoice.test.ts` **FAILED** (exit `1`, 2/5 failed: an OTC-only cart resolved `{ orderNumber: "BT-F82AD01C", invoiceNumber: "INV-VYM4M4", total: 25.7 }` instead of rejecting with `not_invoice`, and an unapproved client failed to throw `not_invoice`). Restored -> exit `0` (5/5 passed).

2. **Fulfillment stock conservation and retry checker** — [`checks/fulfillment-stock-falsification.txt`](checks/fulfillment-stock-falsification.txt)
   - Command: `env -u SHIPSTATION_TEST_SCHEDULE python3 packages/backend/verification/prove_checker.py` (exit `0` after detecting all 3 mutants and passing both restored scopes).
   - *Mutant 1 (`convex/lib/stock.ts`, reservation increment omitted):* Caught `stock-conservation` in 10 states / 20 transitions (`Shortest trace: fulfillment.submit(A)`).
   - *Mutant 2 (`convex/fulfillment.ts`, checkout replay guard removed):* Caught `retry-terminal-safety` (`Shortest trace: fulfillment.submit(A) -> fulfillment.submit(A)`).
   - *Mutant 3 (`convex/fulfillment.ts`, dispatch replay guard removed):* Caught `retry-terminal-safety` (`Shortest trace: fulfillment.submit(A) -> fulfillment.ship(A) -> fulfillment.ship(A)`).

## Open gates

- **ShipStation dispatch leg of Check B (`INCONCLUSIVE`):** No listed SKU on `dev:cheerful-crow-480` has warehouse stock, so confirming payment on `BT-5F42B7E4` moved the order to `paid` / `processing` / `awaiting_stock` (matching a paid card order `SQ-ANLGWUZY` on dev). Receiving stock on dev was skipped so the tour would not trigger real ShipStation API calls.
- **Live SendGrid delivery of `invoice_issued` email (`INCONCLUSIVE`):** `SENDGRID_API_KEY` is unset on dev; content and scheduling are verified via `convex/memberMail.test.ts`, `convex/checkoutInvoice.test.ts`, and `media/12-invoice-email.png`.
- **Production environment configuration (operator gate):**
  - Set `BANK_TRANSFER_INSTRUCTIONS` in Convex env before launch (until set, confirmation, account order, invoice, and email display the fallback placeholder).
  - Confirm `STOREFRONT_COMMAND_BEARER` is set on prod Convex (now set and live-verified on dev).
- **Existing Rx buyers (operator gate):** Staff must approve existing Rx buyers via PR #90's Rx approval workflow before merging PR #93; after merge, any client without Rx approval for the ship-to state cannot order `provider_only` SKUs.
- **Merge order coordination with PR #91 (`t3/restricted-sku-class`):** PR #91 adds the `restricted` SKU class to `DistributionClass`. Whichever of PR #93 or PR #91 merges second must add `restricted: null` to `METHOD_BY_CLASS` in `packages/backend/convex/lib/payment.ts` (enforced by TypeScript's exhaustive `Record<DistributionClass, PaymentMethod | null>`).
- **Human acceptance required:** Tier 1 checkout, Rx approval, and fulfillment stock change; does not auto-merge.
