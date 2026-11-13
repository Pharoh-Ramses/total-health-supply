# Recurring charge review

Reviewed 2026-11-12 from source and from Square's current Payments, Cards, webhook, and idempotency docs. No product code, provider record, or deployment changed. Tests were not run.

The company purchasing dashboard needs a saved card to charge on a schedule and to create a normal warehouse shipment. The selected contract does that by charging first, then calling the existing `acceptCheckout` path. It does not reserve stock before Square.

## Judgment

The proposal in [recurring-design.md](/home/ramses/Code/total-health-supply/.scratch/account-dashboard/recurring-design.md) is right about where the schedule lives, who owns the card, and what must happen after a lost Square response. Its stock step is not implementable on the helpers it names.

`insertOrder` reserves `Math.min(quantity, available)` and stores the rest as `procureQty`. It does not refuse a short line. `acceptCheckout` requires a Square payment id, writes the storefront order, and finds an existing fulfillment order only when `externalOrderId` equals that payment id. A fulfillment row created earlier under an occurrence key will not match. `fulfillCheckout` will insert a second order and reserve again. `applyPayment` marks the fulfillment order paid, reserves remaining free units, and opens purchasing for what is still short. It does not create the storefront order and it does not change `ordersCount` or `totalSpent`.

A normal shipment in this codebase is the paid checkout path. Charge, then `acceptCheckout`, then the payment gate, then ShipStation only when the order is paid, fully reserved, and weighed. The selected contract uses that path. A full reservation before the charge is a new stock policy. It needs a new writer and a completion mutation that must not call `acceptCheckout`.

[recurring-api.md](/home/ramses/Code/total-health-supply/.scratch/account-dashboard/recurring-api.md) already moves create onto an action and keeps the lower-of price rule. It still says a pre-send cancel releases stock. That release has nothing to release under the selected contract.

## Score

| Gate | Proposal | Selected |
| --- | --- | --- |
| Reserve before payment, using a helper that exists | Fail. `insertOrder` is partial, and `acceptCheckout` would open a second order. | Pass. No pre-charge reservation. `acceptCheckout` runs only after `COMPLETED`. |
| Owner and consent at create and at execution | Pass, once create is an action. A mutation cannot call Square. | Pass. `shopperAction` exists and is unused. The cron has no Clerk identity. |
| One immutable occurrence | Pass, if the plan row is written in the same mutation as the insert. | Pass. Same rule. |
| Square request matches card-on-file seller charge | Incomplete. Omitting `verification_token` and `customer_details` is the documented production seller-initiated shape. | Pass. Those two fields stay absent. |
| No second charge after a lost response | Pass on state. The payment-list scan is not a `reference_id` lookup. | Pass. No second POST. Webhook or a known payment id only. |
| Decline and cancel release stock once | The idempotent cancel exists, and this contract never needs it before payment. | Pass. Nothing was reserved. |
| Quote matches a current helper | Fail. No helper returns the lower of company price and retail minus 5 percent. | Pass. `shopperPrice`, otherwise listing retail. No 5 percent. |
| Environment cannot silently change | Incomplete. `readEnvironment` defaults a missing value to sandbox. | Pass. Exact `sandbox` or `live`, or the worker refuses. |
| Signed webhook can finish a lost response | Feasible, and optional in the proposal. Lost responses then wait for a person. | Required for automatic completion. Signature key, exact URL, raw body. |
| Card setup can run where the nonce exists | Pass. | Pass. Setup stays in `saveCardAction`. |

## Selected contract

One plan is one shipment cadence for one owner and one saved card. Company order history stays shared through `clientId` on the storefront order. The schedule list is owner-only. A colleague does not receive the card id, the Square customer id, or a charge payload.

The owner sets lines, quantities, cadence, the first charge date, shipping, billing, a saved card, and a ceiling. Consent is an explicit true value for version `routine-charge-v1`. The review screen states all of the following.

- The charge runs at 12:00 UTC on the charge date.
- That date is not a delivery date.
- Shipping and tax are 0, the same amounts checkout charges today.
- The unit price is the approved company price when `shopperPrice` returns one, and otherwise the active listing retail.
- The 5 percent Subscribe & Save discount is not applied.
- The charge will not exceed the accepted ceiling.
- Stock is not reserved before the charge. A short paid order follows the normal warehouse queues.

Weekly means 7 days and biweekly means 14 days, measured from 12:00 UTC. Monthly stores `anchorDay` from the first date. Short months clamp. The next month uses `anchorDay` again, not the clamped day. `getNextDeliveryDate` adds 30 days for monthly and must not be used.

Each due plan creates at most one occurrence, for the latest slot that is due. Missed slots are not charged later. After a completed accepted shipment, `nextAt` becomes the first slot strictly after that completion. A held warehouse result does not advance `nextAt`.

Execution is off unless `RECURRING_PURCHASES_ENABLED` is the exact string `true` and the Square triple below parses. Deploying the cron does not turn charges on. `list` still renders. `create` and `resume` return unavailable.

## Price rule

`company-or-retail-v1` is the rule.

1. The caller is the owner, the stored email was verified at create, and `shopperMemberships` still returns the plan's client as a linked membership.
2. `clients.membership.status` is `approved`. A pending, declined, or removed link refuses.
3. For each line, `shopperPrice` either supplies `unitPrice` or returns null. Null uses `storefrontListings.retailPrice` for an active THS listing.
4. Integer cents are `Math.round(dollars * 100)`, the same conversion as the private `cents` in `packages/backend/convex/lib/clients.ts`.
5. Quantity is a positive safe integer. Each line total and the sum must stay inside the safe integer range.
6. `shippingCents` and `taxCents` are 0. `totalCents` is the sum of line totals. Square is charged `totalCents` and no other amount.
7. A recomputed total above `maximumCents` does not charge. The plan becomes `attention` with reason `price`. A lower total charges. The ceiling is not reduced.

`shopperPrice` already refuses a company price that is not strictly below current retail. Taking the minimum of that price and retail minus 5 percent can charge less than the stored company price. Example arithmetic, not a stored quote. Retail 10.00 dollars, company price 9.60, Subscribe & Save 9.50. The lower-of rule would charge 9.50 and undercut `clientPrices`. Checkout never does this. `getCheckoutSummary` prices public listings and applies `applySubscribeAndSaveDiscount` only for a cart line whose `purchaseType` is `subscribe`. It never reads `clientPrices`.

The Subscribe & Save terms version `2026-08-11` promises that 5 percent. This consent version does not reuse that string.

## Charge lifecycle

Plan state is one of `active`, `paused`, `attention`, or `cancelled`. Attention reasons are `card`, `price`, `membership`, `payment_unknown`, and `warehouse`.

Occurrence state is one of `open`, `charging`, `unknown`, `completed`, `declined`, or `skipped`.

The logical occurrence key is plan id plus `dueAt`. The sweep inserts it and patches the plan in one mutation. Convex documents serializable mutations, so two sweeps that read that index and write the plan cannot both commit. An index by itself is not a unique constraint. The patch is the shared write.

`beginSend` is the only transition from `open` to `charging`. It writes the idempotency key, the reference id, and the amount before any HTTP call. A concurrent caller gets skip. An expired `charging` row becomes `unknown`. It never becomes sendable again.

`qboStock.claim` treats `sending` with an expired lease as runnable and returns the frozen body for another POST. Copying that condition here can charge twice after Square drops the idempotency key. Square's forum answer on CreatePayment says no retention period is published. There is no lookup by idempotency key.

Convex runs a scheduled action at most once. The sweep is what notices a dead action. The sweep may schedule another charge action only while the occurrence is still `open`. After `beginSend`, the sweep schedules no payment POST.

A response body of `TEMPORARY_ERROR` may be posted once more, inside that same action, with the identical frozen request. The retry count is stored first. Any missing HTTP response, timeout, or second failure becomes `unknown` and stops future occurrences. The UI has no retry-payment control.

`settle` runs only when a payment id is known and the status is terminal. `COMPLETED` calls `internal.fulfillment.acceptCheckout` with the frozen lines, the frozen addresses, the owner, the verified email, the payment id, status `COMPLETED`, and the plan environment. `acceptCheckout` is already idempotent on `by_square_payment`. A second settle does not insert another storefront order and does not add customer totals again. `purchaseType` on those lines is `one_time`. Nothing in `crons.ts` reads `subscriptionFrequency`.

`FAILED` or `CANCELED`, or a decline error code, marks `declined` and attention `card`. No fulfillment row exists, so nothing calls `moveStock` or `fulfillment.cancel`. The owner picks a card and consents again through `resume` only after the occurrence is terminal. `resume` does not clear `unknown`.

`unknown` with a payment id may GET `/v2/payments/{payment_id}` and then settle. `unknown` without a payment id waits for `payment.created` or `payment.updated`. `ListPayments` can filter time, location, total, last 4, and brand. It has no `reference_id` or `customer_id` parameter, and the list is eventually consistent. A scan is not proof. The contract does not scan.

Pause or cancel before `beginSend` marks the open occurrence `skipped` and does not call Square. Pause or cancel after `beginSend` stops future slots and leaves the current occurrence alone. The screen says the current charge can still complete.

## Square request

The backend package depends only on `convex`. The action uses `fetch`. It does not import `apps/web/lib/square/cards.ts` or the Square SDK.

Host is `https://connect.squareupsandbox.com` when the parsed environment is `sandbox`, and `https://connect.squareup.com` when it is `live`. Header `Square-Version` is `2026-09-16`. Header `Authorization` is the worker token. The token is never logged.

CreatePayment body, and no other payment fields:

- `source_id` is the card id.
- `customer_id` is the customer whose `reference_id` equals `ownerClerkUserId`.
- `idempotency_key` is the stored key, 1 to 45 characters.
- `amount_money` is `{ amount: totalCents, currency: "USD" }` with `amount` a JSON integer.
- `location_id` is the frozen location.
- `autocomplete` is true.
- `reference_id` is the stored reference, 1 to 40 characters.
- `buyer_email_address`, `billing_address`, and `shipping_address` are the frozen copies.
- `note` is a fixed label under 500 characters.

`verification_token` is omitted. `customer_details` is omitted. Square's card-payments page says a production CreatePayment with a card-on-file `source_id` and neither a verification token nor `CustomerDetails` is processed as seller-initiated. The current checkout POST already has that shape. Adding `customer_details` would leave that documented path.

Before the POST, the action GETs the customer by `reference_id` exact match on the owner Clerk id, then GETs the card. The card must be enabled, must belong to that customer, and must be unexpired. `ownedCard` checks the customer and `enabled === false`. It does not check expiry. The action adds the expiry check. Lookup failures before `beginSend` stay `open` and may retry. A missing, disabled, foreign, or expired card becomes attention `card` and does not POST.

The worker config is one record. `SQUARE_ENVIRONMENT` is exactly `sandbox` or `live`. `SQUARE_LOCATION_ID` and `SQUARE_ACCESS_TOKEN` are non-empty. A missing environment is a refusal. `getSquareServerConfig` defaults a missing `SQUARE_ENVIRONMENT` to sandbox, so the worker must not call it. The plan stores the environment and location from the create-time worker config. A later mismatch refuses before `beginSend`.

Card setup stays in `saveCardAction`. That action requires a browser nonce starting with `cnon:` and calls `cards.create` through the Next Square client. A cron cannot mint that nonce. `listShopperCards` remains the picker. It returns brand, last 4, and expiry for the signed-in Clerk user only.

## Webhook

`packages/backend/convex/http.ts` has a Woo signature check and no Square route. The new route reads the raw body, verifies, and only then parses.

Square's validate page defines header `x-square-hmacsha256-signature` over the subscription signature key, the notification URL, and the raw body. The current PHP SDK builds `notificationUrl + requestBody`, HMAC-SHA256 with the signature key, and base64. The current Go SDK hashes `NotificationURL + RequestBody` the same way. Compare with a constant-time equal. An empty body, a missing key, or a mismatch returns 401 and writes nothing. The key is the webhook subscription key, not `SQUARE_ACCESS_TOKEN`. The URL is `SQUARE_WEBHOOK_NOTIFICATION_URL`, byte for byte the subscription URL, including the path. One worker environment has one subscription.

A verified `payment.created` or `payment.updated` event settles only when `reference_id`, `location_id`, `customer_id`, `amount_money.amount`, and `currency` equal the frozen charge. Event id replay returns the existing outcome. A completed payment finishes the existing occurrence. It never mints a new key.

## Signatures

UI types come from `FunctionReturnType` and `FunctionArgs` on the generated API. The shapes below are the contract those validators must encode.

```ts
type Cadence =
  | { kind: "weekly" }
  | { kind: "biweekly" }
  | { kind: "monthly"; anchorDay: number };

type PlanState =
  | { kind: "active"; nextAt: number }
  | { kind: "paused"; at: number }
  | { kind: "attention"; reason: "card" | "price" | "membership" | "payment_unknown" | "warehouse"; at: number }
  | { kind: "cancelled"; at: number };

type OccurrenceView = {
  id: Id<"routineOccurrences">;
  dueAt: number;
  state: "open" | "charging" | "unknown" | "completed" | "declined" | "skipped";
  totalCents: number | null;
  orderId: Id<"storefrontOrders"> | null;
  fulfillment: "accepted" | "held" | null;
};

type RoutinePurchaseList = {
  availability: { enabled: boolean; reason: string | null };
  consentVersion: "routine-charge-v1";
  pricingRule: "company-or-retail-v1";
  plans: Array<{
    id: Id<"routinePurchases">;
    name: string;
    revision: number;
    lines: Array<{ skuId: Id<"skus">; sku: string; title: string; quantity: number }>;
    cadence: Cadence;
    nextAt: number | null;
    shipping: StorefrontAddress;
    billing: StorefrontAddress;
    maximumCents: number;
    card: { brand: string; last4: string } | null;
    state: PlanState;
    currentOccurrence: OccurrenceView | null;
  }>;
};

type Quote = {
  fingerprint: string;
  lines: Array<{
    skuId: Id<"skus">;
    sku: string;
    title: string;
    slug: string;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }>;
  subtotalCents: number;
  shippingCents: 0;
  taxCents: 0;
  totalCents: number;
  currency: "USD";
  rule: "company-or-retail-v1";
};
```

`list` is a shopper query. It returns only plans whose `ownerClerkUserId` is the caller. `card` is brand and last 4. It is null when the owner has no displayable card. The return has no Square customer id, no card id, no idempotency key, and no payment body.

`quote` is a shopper query. Arguments are lines of `skuId` and `quantity`, plus shipping and billing. The browser does not send prices. The fingerprint covers the rule name, sku ids, quantities, unit cents, and total cents.

`create` is a `shopperAction`. Arguments are `name`, lines, `cadence`, `firstDate`, shipping, billing, `cardId`, `quoteFingerprint`, `maximumCents`, `consentVersion` equal to `routine-charge-v1`, and `consentAccepted` equal to true. It GETs the card, then an internal mutation recomputes the quote, checks consent, membership, ceiling, weight, and worker config, and inserts the plan. A changed fingerprint refuses. Return is `{ planId }`.

`pause` and `cancel` are shopper mutations. Argument is `planId`. Return is `{ inFlight: boolean }`. `inFlight` is true when the current occurrence is `charging`, `unknown`, or `completed` and the plan can no longer stop that charge.

`resume` is a `shopperAction`. Argument is `planId` only. It rechecks the saved card, membership, and quote. A total above the stored ceiling stays paused. There is no second fingerprint argument. The ceiling is the consent. Return is `{ planId }`. Resume refuses `unknown`, `cancelled`, and a plan whose card no longer verifies.

Internal mutations are `claimDue`, `beginSend`, `settle`, `markUnknown`, and `reconcilePayment`. The internal action is `charge`. None of them are public and none take a paid flag from the client. `access.ts` must name every new shopper query, mutation, and action. `shopperAction` already sets access `shopper`. `access.test.ts` fails when a public function is missing from `ACCESS`.

`StorefrontAddress` is the existing `storefrontAddress` validator. v1 requires `country` `US`, a US state code, and a ZIP code, because the review screen is the company account and the API note already limited v1 to the US. Checkout's country list is wider and is not imported.

## Proven concerns

These are blockers or hard gates. Each one was checked against a function or a current Square page.

- Reservation before payment, as written, is not feasible. `insertOrder` at `fulfillment.ts` reserves a partial ship quantity. `acceptCheckout` dedupes fulfillment on the payment id. Completion has to be `acceptCheckout` after `COMPLETED`, or a new helper that `acceptCheckout` must not also run.
- The payment gate is real for orders that do get created. Unpaid orders stay `awaiting_payment`. `markDispatched` refuses unpaid. `refreshOrder` enqueues ShipStation only for `ready_to_send`, which requires paid, no unmet units, and a positive `weightOz`. Missing weight is an exception after payment, so prepare refuses a missing or non-positive `weightOz` before any charge.
- `resolveItems` reads `wholesalePrices` for the storefront's own client. The shopper company price is `clientPrices` through `shopperPrice`. The charge path passes sell unit prices into `acceptCheckout`. It does not read `wholesalePrices` as the company price.
- Create-time card ownership cannot live only in a Next action. A shopper JWT can call a public Convex function directly. `create` as `shopperAction` performs the Square GET. The charge action performs it again. There is no user auth on a scheduled function. Convex's scheduling page says auth is not propagated and an action runs at most once.
- Membership at execution uses the stored verified email with `shopperMemberships`. A `removed` link drops that client. `membershipsOf` does not put order history back for a removed person. Execution cannot read Clerk `emailVerified` again.
- Consent is not the checkout checkbox. `subscribeTermsAccepted` is not stored as a schedule. The plan stores the version and the accepted time. `consentAccepted` must be true.
- The idempotency key and reference id are written once in `beginSend` and never rebuilt from the clock, the retry count, or a profile edit. `reference_id` maximum is 40. `idempotency_key` maximum is 45. The same key with a different body is an error, not a replay.
- A lost response is not a decline. `unknown` does not POST again and does not advance the cadence. No match on a payment list is not evidence of no charge.
- Decline and cancel before `beginSend` have no stock effect. `fulfillment.cancel` is idempotent only after it has set `cancelled`. Calling `moveStock` release from the recurring worker as well would be a second release. The selected contract calls neither.
- Customer totals move inside `acceptCheckout` when the payment id is new. Calling it on a non-completed payment would still count the order. `settle` passes `COMPLETED` only.
- A held fulfillment still means the card was charged. The occurrence is `completed` with `fulfillment: "held"`, the plan is attention `warehouse`, and `nextAt` does not move. Staff already have `retryHeldCheckout`. Recurring code does not call it.
- Environment defaulting is a bug if copied. `readEnvironment` returns sandbox unless the value is exactly `live`.
- The webhook signature key and the access token are different secrets. Verification uses the raw body and the configured notification URL before any payment field is trusted.
- `packages/backend/package.json` has one dependency, `convex`. Card create needs the browser nonce in `saveCardAction`. That API is feasible only in the web app.

## Preferences

These are choices. They are not existing rules.

- Owner-only schedule list. Company members already see the resulting order when `clientId` matches. A later company schedule read can omit the card. v1 does not build it.
- No 5 percent, and no lower-of comparison. Say if retail with no company price should use `applySubscribeAndSaveDiscount` instead. That needs a new rule name and a new consent version.
- `resume` trusts the stored ceiling and does not ask for a second fingerprint.
- One same-action retry for a received `TEMPORARY_ERROR`. A stricter rule is to treat that code as `unknown` too.
- US addresses only in v1.
- Charge time fixed at 12:00 UTC.
- Do not charge when the recomputed total is above the ceiling. A lower total still charges.
- Out-of-stock still charges, then the warehouse procures, because that is the current paid checkout. Say if the screen must instead refuse unless every unit is free on MAIN. That is the rejected full-reservation design, and it must not call `acceptCheckout`.

## Test gates

Use convex-test for handlers. Fake the Square HTTP boundary. Do not claim a live sandbox charge. The account record already says the previous sandbox credentials returned 401.

- An anonymous caller, a foreign plan, an unverified email, a pending or declined membership, and a removed member cannot create, pause, resume, or cancel. A removed member is not charged by a later sweep.
- A client-supplied unit price cannot change the stored cents. A stale fingerprint refuses. A total above the ceiling does not POST. A company price from `shopperPrice` is charged without taking 5 percent off. Retail is charged when `shopperPrice` returns null, also without 5 percent.
- A card for another customer, a disabled card, an expired card, or a missing card does not reach CreatePayment. `list` for the owner does not include another person's cards.
- Two sweeps and two `beginSend` calls produce one occurrence and one POST.
- A crash before `beginSend` leaves `open`, and a later sweep may charge. A crash after `beginSend` becomes `unknown` and does not POST. An expired lease does not POST. A copied `qboStock.claim` runnable condition would fail this test.
- `acceptCheckout` replay on the same payment id leaves totals, lines, and the fulfillment id unchanged. A second `settle` is `duplicate`.
- A decline does not insert a fulfillment order and does not call `moveStock`. Cancel before `beginSend` does not call Square. Cancel after `beginSend` leaves that occurrence in place and sets no later `nextAt`.
- A webhook with a bad signature writes nothing. A matching `COMPLETED` event finishes the unknown occurrence. The same event id does not create a second order. A list-payments scan is not a test path.
- Worker environment `live` refuses a plan stored as `sandbox`, and the reverse. An omitted `SQUARE_ENVIRONMENT` refuses. The enabled flag refuses unless it is exactly `true`.
- January 31, 2026 at 12:00 UTC next lands on February 28, 2026, then March 31, 2026. January 31, 2028 lands on February 29, 2028, then March 31, 2028. Weekly, biweekly, and a multi-interval outage each create one occurrence.
- Missing `weightOz` refuses before a charge. A short catalog listing still charges in the stock test, and the fulfillment result is the normal `acceptCheckout` outcome, including `held` when the SKU cannot resolve. `held` does not advance the cadence.
- The browser path creates a schedule against the fake adapter, reloads it, pauses it, resumes it, and cancels it. The screen shows the next 12:00 UTC date, the priced total, the card last 4, the address, zero shipping, and zero tax. A typecheck is not that proof.

Changing `fulfillment.ts` stock behavior would require `.agents/skills/verify-fulfillment-stock/SKILL.md`. This contract does not change that file, so that checker is not part of the gate.

## File ownership

- `packages/backend/convex/lib/recurring.ts` owns the cadence math, the quote fingerprint, the cents conversion, the state transitions, and the webhook signature compare.
- `packages/backend/convex/recurring.ts` owns the shopper functions, the internal occurrence mutations, and the sweep.
- `packages/backend/convex/recurringPayments.ts` owns the internal charge action and the Square `fetch` adapter.
- `packages/backend/convex/schema.ts` adds `routinePurchases` and `routineOccurrences`.
- `packages/backend/convex/crons.ts` adds the bounded sweep. The enabled flag stays off.
- `packages/backend/access.ts` lists the new shopper functions.
- `packages/backend/convex/http.ts` adds the Square webhook route and does the signature check before `reconcilePayment`.
- `packages/backend/convex/fulfillment.ts` stays the only stock and payment-gate writer. Recurring code calls `acceptCheckout` and does not add a helper.
- `apps/web/app/actions/recurring.ts` parses the form and calls the shopper API with the Clerk Convex token. It does not accept an owner, a company, a price, a payment result, or a Square customer id from the browser.
- `apps/web/app/(site)/account/routine-purchases/page.tsx` and `apps/web/components/account/routine-purchases.tsx` render the list, the review, the consent checkbox, and the controls. Card setup remains `apps/web/app/actions/payment-methods.ts`.

One backend owner edits the schema, the execution files, and `access.ts`. The UI can wait on the return validators. Two people do not edit the generated API together.

## Decision record

Model the Domain separated the schedule from the occurrence and then dropped reservation states the fulfillment tables do not have.

Make Operations Idempotent kept one frozen Square request and made a lost response a stop, not a new key.

Boundary Discipline put Clerk identity on the shopper action, Square HTTP in the charge action, and stock writes inside `acceptCheckout`.

Type System Discipline kept `declined` and `unknown` as different states and kept the environment as an exact union.

Laziness Protocol removed the second order writer, the payment-list scan, and the extra resume fingerprint.

Foundational Thinking made the plan row and the occurrence row the shared data, with `acceptCheckout` as the shipment step.

Attack the Premise tested the claim that `insertOrder` already reserves every unit before payment. It reserves only the free quantity.

Redesign from First Principles treated the scheduled charge as a headless checkout and sent it through the paid checkout mutation.

Minimize Reader Load left `fulfillment.ts` unchanged so the next reader still has one stock writer.
