# Automatic routine purchases

The client wants a company purchasing dashboard where a saved purchase can charge an authorized card and enter the warehouse on schedule. This design adds that behavior. It does not turn purchase-history suggestions into promises of scheduled orders.

This is a design from source inspection. No product code, database, provider records, or deployment changed. Tests have not run in this pass.

## Decision

Put the durable schedule, occurrence state, pricing, and execution in Convex. Use its existing cron, internal mutation, internal action, and sweep pattern. Keep the UI and saved-card management in the web app. The card used by a schedule remains the creating person's card. Another company member can see the order but cannot use that person's card to create or change a schedule.

A Convex action uses a small Square REST adapter. It avoids importing Next auth, cookie cart state, or application modules into the backend. The backend package currently depends only on Convex. Adding the full Square SDK is optional and not needed for three provider reads and one payment request. Keep merchant environment, location, and token together in parsed backend configuration.

Rejected alternative. A Vercel cron would reuse the existing Square SDK but require a new cron configuration, inbound worker bearer, and Convex command endpoints. No web cron currently exists. Convex already owns the durable business records and has reliable scheduling. A web callback scheduled by Convex adds two deployments and another secret to every charge.

## Evidence and current gaps

- `apps/web/lib/square/cards.ts` finds a Square customer by `referenceId` equal to Clerk user ID. `ownedCard` rejects another customer's card and a disabled card.
- `apps/web/lib/cart/checkout.ts` prices public listings and applies the current 5 percent Subscribe & Save reduction. It does not apply `clientPrices`.
- `packages/backend/convex/lib/clients.ts` owns `shopperPrice` and membership rules. A price is offered only for an approved client and an active listing below retail.
- `packages/backend/convex/fulfillment.ts` accepts checkout by Square payment ID. It records the paid storefront order even when warehouse resolution fails. Warehouse allocation, payment gates, and ShipStation delivery already exist.
- `packages/backend/convex/qboStock.ts` already freezes a request at claim and records a sending lease. Its cron sweep recovers stalled jobs.
- `packages/backend/convex/crons.ts` has no routine-purchase job.
- `packages/backend/convex/lib/access.ts` derives the caller from Clerk. A scheduled action receives no user session. Store the verified authorization when the person creates the schedule, and recheck current membership before each occurrence.
- `packages/backend/access.ts` explicitly lists every public function. New shopper queries and mutations must be added there.

## Product contract

The smallest complete schedule holds a named product list, positive whole quantities, weekly, biweekly, or calendar-monthly cadence, a first charge date, shipping and billing address snapshots, the owner's saved card, and an agreed charge ceiling. The owner explicitly accepts recurring charges before activation. No prechecked consent.

Use one schedule for one shipment. Group products that share the same cadence and address. The current checkout metadata is not retroactively converted into schedules.

The first version schedules charges at 12:00 UTC on the selected date. Show that time in the review screen. Weekly and biweekly mean 7 and 14 days. Monthly means the same calendar day, clamped for short months, with the original day restored the next month. It must not silently inherit the existing 30-day display calculation.

At each occurrence, use the lower of current approved company pricing and the ordinary Subscribe & Save price. Do not stack another 5 percent on negotiated prices. This is a proposed default, not an existing pricing rule. The review screen shows the actual rule and final total. Set the ceiling to the amount the client accepted. A higher current total pauses for approval. A lower total can charge. Quantities, shipping, card, ceiling, and consent are versioned together. Changes affect future occurrences only.

The current checkout has no shipping or tax calculation. A recurring quote must disclose the same zero totals explicitly. Do not add estimated shipping or tax after consent. Additional charges require a new reviewed quote.

Default to no charge when products are unavailable. Reserve stock before calling Square if the UI promises that behavior. A listing-only check is not a reservation and loses a race against another order. Existing `insertOrder` reserves an unpaid fulfillment order and its payment gate prevents dispatch. Reuse that behavior through a narrow recurring preparation helper instead of writing inventory directly in the worker.

The charge date is not a delivery guarantee. Successful payment releases the existing normal warehouse process. No recurring code marks an order physically dispatched or creates fake tracking.

## Caller usage first

The routine-purchases page reads `api.recurring.list` and server-loads the signed-in person's saved cards through `listShopperCards`. It never exposes Square customer IDs or other people's cards.

The create dialog chooses products and quantities, a date and cadence, an address, and a card. It calls the authenticated `api.recurring.quote` through a Next server action. The backend returns the priced lines, charges, ceiling suggestion, and explicit refusals. The submit action calls `api.recurring.create` with the displayed quote fingerprint, the desired ceiling, the selected card ID, and explicit consent. Creation recomputes the quote inside the transaction. A changed fingerprint refuses without activation.

The owner can call `pause`, `resume`, and `cancel`. Resume recomputes eligibility and quote. A declined card requires selecting a new saved card and renewed consent. The read returns action permissions so a company colleague sees the schedule without receiving its card ID or payment instructions. For a smaller first version, make the entire list owner-only and label it clearly. Keep company order history shared.

A scheduled internal mutation obtains one due occurrence, verifies current eligibility, freezes the quote, creates its unpaid order and stock reservation, and schedules the charge action. An internal action verifies Square ownership and configuration, then obtains permission to send from a final atomic mutation. It sends only the frozen request. Its outcome is written to the occurrence. A completed payment atomically marks the existing prepared order paid, attaches the Square payment ID, and advances the schedule once.

## Types and signatures

These are design sketches, not added source exports. Derive stored types from Convex validators and derive UI return types from generated API functions.

```ts
type Cadence =
  | { kind: "weekly" }
  | { kind: "biweekly" }
  | { kind: "monthly"; anchorDay: number };

type PlanState =
  | { kind: "active"; nextAt: number }
  | { kind: "paused"; at: number }
  | { kind: "attention"; reason: "card" | "price" | "stock" | "membership" | "payment_unknown"; at: number }
  | { kind: "cancelled"; at: number };

type OccurrenceState =
  | { kind: "prepared" }
  | { kind: "sending"; firstSentAt: number; leaseUntil: number }
  | { kind: "unknown"; firstSentAt: number; detail: string }
  | { kind: "payment_pending"; paymentId: string }
  | { kind: "paid"; paymentId: string; receiptUrl?: string }
  | { kind: "ordered"; paymentId: string; storefrontOrderId: Id<"storefrontOrders"> }
  | { kind: "declined"; code: string }
  | { kind: "cancelled_before_charge"; at: number };

type Quote = {
  fingerprint: string;
  lines: Array<{ skuId: Id<"skus">; sku: string; quantity: number; unitPriceCents: number }>;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  currency: "USD";
};

quote({ lines, shipping }): Promise<Quote | Refusal>;
create({ lines, cadence, firstDate, shipping, billing, cardId, quoteFingerprint, maximumCents, consentVersion, consentAccepted }): Promise<Created | Refusal>;
list({}): Promise<RoutinePurchaseSummary[]>;
pause({ planId }): Promise<PauseResult>;
resume({ planId, reviewedQuoteFingerprint }): Promise<ResumeResult>;
cancel({ planId }): Promise<CancelResult>;

// All execution functions are internal. No public paid or worker flags.
prepare({ planId, expectedRevision, dueAt }): Promise<Prepared | Skip>;
beginSend({ occurrenceId, verifiedCardBinding, target }): Promise<Send | Skip>;
recordOutcome({ occurrenceId, outcome }): Promise<void>;
sweep({}): Promise<void>;
charge({ occurrenceId }): Promise<void>;
```

`routinePurchases` stores `ownerClerkUserId`, `ownerVerifiedEmail`, `customerId`, `clientId`, `revision`, normalized lines, cadence, addresses, card ID, environment and location, consent version and accepted time, maximum cents, state, and creation time. Never store a raw card number, CVV, or secret. An index on owner supports the first UI. An index on client supports a later company read. An index on state kind and next time supports the sweep.

`routineOccurrences` stores plan ID, revision, due time, deterministic occurrence key, immutable quote and Square request body, prepared storefront and fulfillment order IDs, and state. Its logical unique key is plan ID plus due time. Convex's transactional read-before-insert enforces uniqueness. An index alone is not a unique constraint.

Store card ID in the private plan record. Public summaries expose only card brand and last four digits plus `canManage`. They must not expose the Square customer ID or charge payload.

The immutable request includes environment, location, customer ID, card ID, amount, currency, buyer contact, billing and shipping addresses, reference ID, and idempotency key. Reference ID must fit Square's 40-character limit. Derive the idempotency key once from the occurrence ID and persist it. Do not include time, retry number, or mutable profile data in later requests.

## Execution and failure behavior

1. `prepare` refuses a pending or declined membership, a removed owner, an inactive client or storefront, invalid quantities, an unlisted or ambiguous SKU, missing weight, invalid address, missing price, an excessive amount, or insufficient stock. It recomputes with the authoritative listing, client terms, and stock. It creates one unpaid storefront and fulfillment order, reserves all requested units in the same transaction, and records the occurrence. A partial reservation is refused and rolled back. Scheduling the action belongs in that transaction.
2. The action reads the configured merchant environment and location. Both must match the plan's frozen target. It resolves the Square customer whose reference ID equals `ownerClerkUserId`, and retrieves the card. An enabled, unexpired card must belong to that customer. A changed customer or wrong card blocks before a charge. Lookup failures are safe to retry because no payment request has started.
3. `beginSend` checks plan revision, current pause or cancel state, and the prepared occurrence. It freezes the exact request and changes prepared to sending. Only the invocation receiving `Send` may issue CreatePayment. A concurrent worker receives Skip. Once sending begins, cancellation only cancels future occurrences. The UI must say the current order may complete.
4. Square's CreatePayment call uses the owned card ID, customer ID, persisted key, and exact frozen amount. It uses seller-initiated card-on-file behavior. Do not reuse a browser verification token or pretend that the customer is present.
5. A completed payment becomes paid. The completion mutation attaches the payment evidence and storefront record to the already reserved order, calls the existing payment transition, sets ordered, and advances the schedule in the same transaction. It checks occurrence state and payment ID first. Repeating completion cannot create another order, add customer totals twice, or reserve twice.
6. A terminal provider decline becomes declined and attention. Release the unpaid reservation exactly once. Do not automatically try another saved card. The owner chooses a card and reviews a new occurrence. Cancelled-before-charge also releases once.
7. A timeout, lost response, crash after beginSend, or unknown payment status becomes unknown. Preserve the reservation and stop future occurrences for the plan. Do not declare the card uncharged. The job is visible for support reconciliation.
8. A known payment ID with a nonterminal status is payment_pending. Retry provider GET reads. A known completed payment whose local commit failed remains paid and retries only the local completion mutation.
9. A plan overdue by many intervals creates at most the current occurrence. After success, compute the first future cadence date. Do not charge once for every missed period after downtime.

A plain lease expiration does not grant permission to send again. It proves only that the worker is stale. `sending` with an expired lease becomes unknown. This design deliberately favors an attention state over a possible second charge.

Square does not publish a CreatePayment idempotency-key retention period. Never invent a safe indefinite replay window. An unknown charge must reconcile using a verified Square payment webhook, a known payment ID, or a bounded payment-list scan matching the persisted occurrence reference, merchant location, customer, amount, and currency. No match is not proof that no charge happened. Keep unknown until authoritative evidence or explicit staff resolution exists. A matching completed payment may finish the existing occurrence. Never generate a new key for it.

For the smallest first delivery, support the known-ID polling and an explicit staff reconciliation path. Unknown-response recovery requires adding a signed Square payment webhook or support using the provider dashboard. The UI cannot offer a blind Retry payment button. A webhook is the stronger production completion gate because it recovers the response-lost case automatically.

## File ownership

- `packages/backend/convex/lib/recurring.ts` owns validators, cadence calculation, quote fingerprint, and pure state decisions.
- `packages/backend/convex/recurring.ts` owns shopper APIs, internal occurrence mutations, and bounded sweep.
- `packages/backend/convex/recurringPayments.ts` owns the internal payment action and Square boundary adapter.
- `packages/backend/convex/schema.ts` adds plans and occurrences.
- `packages/backend/convex/crons.ts` schedules the bounded sweep. Do not enable charges merely by deploying code.
- `packages/backend/access.ts` classifies shopper APIs. Generated API output follows the repository generator.
- `packages/backend/convex/fulfillment.ts` supplies narrow preparation and completion helpers that reuse current stock and payment behavior. Do not imitate allocation in recurring code. This is the one implementation owner for stock integration.
- `packages/backend/convex/http.ts` adds a signed Square payment webhook only if automatic unknown-response reconciliation is included. It must verify the provider signature against the configured public webhook URL before reading payment facts.
- `apps/web/app/actions/recurring.ts` parses UI input and calls shopper APIs with Clerk-backed Convex auth. It does not accept an owner, company, price, payment result, or Square customer ID from the browser.
- `apps/web/app/(site)/account/routine-purchases/page.tsx` and `apps/web/components/account/routine-purchases.tsx` render the list, setup/review form, consent, next charge, and controls.

Use one backend implementation owner for schema, execution, and fulfillment integration. UI can proceed independently after agreeing on API types. Do not let two workers edit the generated API or schema together.

## Configuration and rollout

Parse `RECURRING_PURCHASES_ENABLED`, `SQUARE_ENVIRONMENT`, `SQUARE_LOCATION_ID`, and `SQUARE_ACCESS_TOKEN` in the Convex worker. Default execution is disabled. The target is explicit, never a sandbox-to-live fallback. Browser activation returns unavailable if no matching worker configuration exists. A missing switch must not display a working automatic schedule.

The owner can create and test schedules against a fake Square adapter locally. No real charges, invitations, inventory movements in production, or external deployment belong to design verification. Production enablement is a later reviewed configuration action. Existing Square sandbox credentials previously returned 401 according to the account verification record, so live sandbox execution is presently unverified.

Changing reserved stock or fulfillment helpers triggers `.agents/skills/verify-fulfillment-stock/SKILL.md`. Run the full bounded checker and its specified checks after that integration.

## Verification contract

Use actual Convex handlers through convex-test. Fake only the external Square network boundary.

- Anonymous callers, foreign plans, wrong client links, unverified identity, and pending membership cannot activate or manage a plan. A removed member cannot be charged by a later schedule.
- A forged lower total or stale quote cannot lower the recorded amount or exceed consent. Negotiated pricing follows the same helper as display. Quantities are positive safe integers and subtotal multiplication stays in the safe integer range.
- An unrelated, disabled, expired, or missing saved card never reaches CreatePayment. The UI does not list a colleague's card.
- Two simultaneous due sweeps and two action claims produce one occurrence, one payment attempt, one storefront order, and one reservation.
- Crash before beginSend safely retries. Crash after beginSend becomes unknown and never makes another payment request.
- A completed payment with a failed local commit retries the local commit only. Duplicate completion and webhook replay leave all business fields unchanged.
- Pause before beginSend prevents payment and releases stock. Pause after beginSend cancels the future schedule and accurately reports the current occurrence in progress.
- A stale lease does not authorize a second charge. An unmatched provider reconciliation stays unknown.
- Insufficient stock rolls back all reservations before a charge. A terminal decline releases stock once. An ambiguous charge preserves its reservation for reconciliation.
- Monthly January 31 runs February's last day, then March 31. Leap year, weekly, biweekly, and missed intervals remain deterministic.
- Product price increase above the agreed ceiling pauses without a charge. Removing a product or changing the merchant environment blocks the occurrence.
- Browser verification creates a sandbox/fake schedule, reloads it, pauses it, resumes it, and cancels it. Show the actual upcoming date, amount, card last four digits, and address. Never claim automatic purchasing works from a screenshot or typecheck.

## Principles that changed the design

Model the Domain produced separate schedule and occurrence state unions. A cadence hint cannot become an active recurring charge.

Make Operations Idempotent produced one immutable occurrence and a no-recharge unknown state. A stale worker cannot fabricate evidence that a charge failed.

Boundary Discipline put identity in the shopper API, provider ownership in the Square adapter, and inventory transitions in fulfillment. The browser cannot submit payment facts.

Type System Discipline keeps paid and unknown states distinct and derives API types from validators. It prevents a UI error message from turning an ambiguous payment into a safe retry.

## Primary references

[Square card payments](https://developer.squareup.com/docs/payments-api/take-payments/card-payments) documents saved-card customer binding and seller-initiated handling.

[Square's idempotency retention answer](https://developer.squareup.com/forums/t/how-long-are-idempotency-keys-retained-for-the-createpayment-endpoint/28303) states that no retention period is published. This is the reason unknown occurrences do not resend indefinitely.

[Convex scheduled functions](https://docs.convex.dev/scheduling/scheduled-functions) documents atomic scheduling from mutations, at-most-once actions, and lack of propagated authentication. The sweep and stored owner authorization address those limits.
