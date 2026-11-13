# Account dashboard backend

Read on 2026-11-12 from source. No product code was changed. No tests were run. A page that renders a control is not evidence that the workflow exists. Each claim below names the function that reads or writes the data.

The shop account is a company purchasing record. The company is a `clients` row. The person is a Clerk user with a `storefrontCustomers` row. WooCommerce account pages are a display shape in `apps/web/lib/commerce/queries.ts`. They are not the store.

## Overview

`apps/web` account routes call shopper Convex functions. Those functions take the caller from the Clerk JWT. They do not take a `clerkUserId` argument. Company membership, negotiated prices, price requests, and company orders hang off one client. Checkout still charges the public listing price. Nothing places a later order from a saved cadence.

## Key concepts

**Shopper.** `requireShopper` in `packages/backend/convex/lib/access.ts` reads `identity.subject` and sets `verifiedEmail` only when `identity.emailVerified === true`. An unverified shopper can read some of their own rows. Writes that record an email refuse with `unverified_email`. `shopperMemberships` in `packages/backend/convex/commerce.ts` drops `linked` rows when the email is unverified, so an unverified person is not a member of a client they were invited to.

**Customer.** `thsAccount` loads the THS storefront and the `storefrontCustomers` row indexed by `by_storefront_clerk`. Billing, shipping, `ordersCount`, and `totalSpent` live on that person. They are not company totals.

**Client.** `shopperClientId` returns the first membership from `membershipsOf` in `packages/backend/convex/lib/clients.ts`. Linked rows sort by `at` descending. The order-history client is appended only when no `linked` or `removed` row covers it. Staff addresses ending in `@totalhealth.supply` get no memberships. There is no argument to pick a second client.

**Membership.** `clients.membership.status` is `pending`, `approved`, or `declined`. Joining creates `pending`. Staff `client.decideMembership` approves or declines. Prices are withheld until `approved`.

**Price terms.** `clientPrices` is what the company pays. `termsOf` yields `staff`, `retail`, or `order_history`. `shopperPrice` returns a number only when the terms are not `retail`, the THS listing is active, and the unit price is strictly below that listing's `retailPrice`. `wholesalePrices` is a different table. Fulfillment and the staff catalog read it. Shopper account queries do not.

**Price request.** `priceRequests` holds at most one open row per client. The row stores the saved SKU ids at request time. Closing it does not write a price.

## How it works

### Auth and ownership

`apps/web/proxy.ts` calls Clerk `auth.protect` for `/account`, `/member`, `/welcome`, and `/checkout`. That gate does not run inside Convex.

`getShopperConvexClient` in `apps/web/lib/convex/client.ts` loads the Clerk `convex` JWT template and calls `setAuth`. If the template is missing, the helper returns null. `getAccountPortal` then returns `{ kind: "signed_out_of_shop" }` without calling Convex. That frame means "no shopper token," not "Clerk has no session."

`auth.config.ts` trusts `CLERK_JWT_ISSUER_DOMAIN` with application id `convex`.

`account.portal` returns three frames.

- `signed_out_of_shop` when the shopper has no THS customer row.
- `no_client` with the email when no membership resolves.
- `client` with company name, membership status, practice fields from `clients.signup`, `canEditPractice`, and the caller's email and name.

`canEditPractice` is true only when this person's link `via` is `signup`. The edit path is `members.join` again, which updates that same client. It does not attach the person to a different company. `join` refuses when the person already belongs to a client they did not create, including a company-name match. The comment on `join` states that attaching a stranger would hand them the company's prices.

Company orders use `account.orders` and `account.order`. With a client, the list is `storefrontOrders` by `by_client_created`. Without a client, the list is `by_customer`. Detail returns a row when `customerId` is the caller's customer or `clientId` is the caller's client. `account.test.ts` shows a colleague order with the same `clientId` is visible, and a colleague order without it is null. `access.test.ts` shows Bob cannot read Ada's order, and an anonymous call throws `unauthenticated`.

`commerce.listOrders` and `commerce.getOrder` still exist. They keep only rows whose `clerkUserId` equals the caller. They are not the company order list. A dashboard that calls them hides colleagues' orders and shows personal orders the company list omits.

Checkout recording is not a shopper mutation. `apps/web/app/api/checkout/square/payment/route.ts` takes `userId` from `getAuthUserId`. `recordSquareOrder` posts `checkout.accept` through `/storefront/command` with `STOREFRONT_COMMAND_BEARER`. `acceptCheckout` in `packages/backend/convex/fulfillment.ts` trusts that bearer payload. It sets `storefrontOrders.clientId` from `shopperClientId` using `verifiedEmail`. The typed checkout email is not proof. `account.test.ts` shows an unverified checkout is invisible to the company member, and the same payment with `verifiedEmail` stores the client id.

Staff price, membership, and team decisions are internal mutations in `packages/backend/convex/clients.ts`, listed on `WMS_COMMANDS` in `packages/backend/commands.ts`. The WMS server calls `/wms/command` with `WMS_COMMAND_BEARER` after its own access check. A shopper JWT cannot call them.

Saved cards are Square customers keyed by Clerk user id in `apps/web/app/actions/payment-methods.ts`. Convex has no company card table. Addresses saved by `commerce.saveAddresses` patch the caller’s `storefrontCustomers` row only.

### Products and negotiated pricing

`account.catalog` is the company subset. It unions `savedProducts`, `clientPrices`, and the SKU ids on the open price request. It is not the storefront catalog. Each row has `skuId`, `sku`, `title`, `slug` or null, `image`, `retailPrice` or null, `saved`, and `price`.

`price.kind` is `negotiated` with `unitPrice`, `requested`, or `none`. The number is present only when membership is `approved` and `shopperPrice` accepts the terms. A pending member who has a staff price stored still sees `requested` or `none`. An inactive listing yields `slug: null` and `retailPrice: null`. `account.test.ts` walks none, then requested, then negotiated at `0.01`.

`commerce.negotiatedPrices` returns the same below-retail numbers for an approved member, plus `retailPrice`, and returns null otherwise. `clients.test.ts` covers strangers, unverified callers, declined or pending membership, and a price that is no longer below retail. No file under `apps/web` calls this query. `getCheckoutSummary` in `apps/web/lib/cart/checkout.ts` prices each line from `getProductsByIds`, which is public `storefronts.getListingsByIds`. A subscribe line then takes 5 percent off that retail figure in `applySubscribeAndSaveDiscount`. The charged `unitPrice` is what `acceptCheckout` stores. Negotiated prices are not applied at checkout.

Public catalog reads return `wholesalePrice: null`. `access.test.ts` asserts that, and asserts that shopper order and price reads do not contain a product `cost`. Those public reads do return `onHand`, `reserved`, `available`, and `inStock` from the listing. `manageCatalogPage` is the staff read that fills `wholesalePrice` from `wholesalePrices`.

### Negotiation requests

`members.saveProduct` and `members.unsaveProduct` require a verified member and an active THS listing. Saves are unique on `by_client_sku`. `members.requestPrices` copies the current saved SKU ids into the open `priceRequests` row, or inserts one. An empty save list refuses `nothing_saved`. A repeat with the same SKU set does not write. `members.test.ts` covers that, and covers staff closing the request once.

`account.catalog.request` and `members.status.priceRequest` expose `requestedAt`, `skuCount`, and `open` or `closed`. They do not expose who closed it, the staff note, or the offered unit prices inside the request. Staff close with `client.closePriceRequest`. Staff set a number with `client.setPrice` as `staff`, `retail`, or a reset to `order_history`. `refreshClient` may also insert `order_history` prices when a sale line is below today's retail. A `staff` or `retail` row is left alone. An `order_history` price therefore looks like a negotiated price after approval, even when nobody typed a quote.

The shopper cannot approve a domain request. `ensureThsCustomer` may insert `clientUserLinks` with status `requested` when the verified corporate domain matches an approved client. `client.approveUser` is staff-only.

### Orders and shipment tracking

`account.orders` pages summaries. Each summary has `_id`, `orderNumber`, `createdAt`, `status`, `total`, `currency`, `itemCount`, `placedBy`, and `invoiceNumber`. `invoiceNumber` is set only when a `customerInvoices` row for the fulfillment order has status `issued`. Draft invoices are omitted. The summary has no tracking, no line items, and no fulfillment status.

`account.order` adds `lineItems`, `billing`, `shipping`, `receiptUrl`, `paymentMethodTitle`, `source`, `environment`, `paid`, `invoice`, `client.name`, and `tracking`. Line items are the embedded `storefrontOrderLine` values. Those fields are `sku`, `title`, `slug`, `quantity`, `unitPrice`, `lineTotal`, `purchaseType`, and optional `subscriptionFrequency`. They do not include `skuId`. `storefrontOrderLines` does store `skuId` when `matchSku` finds the code, but no shopper query returns that table.

`paid` is the fulfillment order's `paymentStatus === "paid"` when `fulfillmentOrderId` is set. Otherwise it is true for storefront status `processing`, `completed`, or `shipped`. Known storefront statuses are in `packages/backend/convex/lib/orderStatus.ts`. Fulfillment status `received`, `reserved`, `packed`, `shipped`, and `cancelled` is not on the shopper payload. `woo` shipping, tax, discount, and customer note stay on the order document and are not returned.

`tracking` comes from `shipments` for that fulfillment order, excluding `voided` and `state === "voided"`. Each item is `carrier` from `carrierCode`, `number` from `trackingNumber`, and `shippedAt` from `shipDate`. There is no URL. `shipstation.recordLabels` writes those rows and does not consume stock. Woo imports with no fulfillment order contribute an empty tracking array.

`mapPortalOrderDetail` in `apps/web/lib/commerce/queries.ts` sets `trackingNumber: null`, `trackingUrl: null`, and `shipments: []`. Any dashboard that keeps using `PortalOrderDetail` drops the tracking `account.order` already returned. `trackingUrlFor` in `apps/web/lib/shipstation/tracking.ts` can build a carrier URL from code plus number. It is not applied to `account.order`.

### Reorders

`reorderOrderAction` and `reorderPurchaseAction` in `apps/web/app/actions/cart.ts` read `account.order` through `getOrderForCustomer`, then `saveCart`. They do not create an order. `canReorder` is `Boolean(line.slug)` inside `mapLineItem`. The cart `productId` is the SKU string, not `skuId`. `loadListingsByIds` tries `normalizeId` and then `skus.by_sku`. A unique SKU code can still price at retail on the next checkout. A missing slug cannot be reordered by these actions. The reorder does not send `purchaseType` or the negotiated unit price.

### Routine purchases

There is no subscription table and no next-order field. `subscriptionFrequency` exists only on `storefrontOrderLine`. `crons.ts` retries ShipStation, QuickBooks stock posts, and Woo and QBO sync. It does not read subscribe lines.

`getBuyAgainPatternsForCustomer` is the live routine read. It pages `account.orders` by 100, then calls `account.order` once per summary, flattens the lines, and runs `aggregatePurchasePatterns`. That is one list query plus one detail query per order. The products page asks for this and slices to 12. `buildAccountInsights` and its `suggestedRestocks` filter are called only from `apps/web/scripts/verify-purchase-patterns.ts`.

`aggregatePurchasePatterns` groups by SKU string, then variation id, then name. `timesOrdered` counts dated lines. `medianDaysBetween` is the median gap. `suggestFrequencyFromMedianDays` returns `weekly` at or under 10 days, `biweekly` at or under 21, and `monthly` for every larger positive median, including gaps past 45 days. It returns null only when the median is missing or not positive. The suggestion is not stored and does not schedule a charge.

Subscribe and Save is a checkout flag. The payment route requires `subscribeTermsAccepted` when the cart has a subscribe line. The order stores `purchaseType: "subscribe"` and the frequency. The next delivery date is computed in the browser from `getNextDeliveryDate`. Nothing writes that date.

### Team

`account.team` lists `clientUsers` for the caller's client. Each person has email, name, `signedIn`, `isMe`, `joined.via`, `joined.at`, and `canRemove`. `canRemove` is true only when the link is `linked`, `via` is `invite`, and `by` is the caller's Clerk id. Signup owners, staff links, approved domain requests, and order-history users are not removable here.

`account.inviteUser` requires a verified member and an approved membership. `linkEmail` refuses a pending company with `no_membership`, refuses staff emails, and is idempotent. The Next action `inviteAccountUser` then calls Clerk `invitations.createInvitation`. If that mail fails after the Convex link, the action returns an error and the person stays linked. `account.removeUser` refuses anyone the caller did not invite.

## Workflow inventory

| Workflow | State | Evidence |
| --- | --- | --- |
| Company frame and membership | Present | `account.portal`, `members.status`, `members.join` |
| Saved products | Present for a member | `members.saveProduct`, `members.unsaveProduct` |
| Negotiated price display | Present after approval, and only below current retail | `account.catalog`, `commerce.negotiatedPrices`, `shopperPrice` |
| Charging the negotiated price | Missing | Checkout uses listing retail in `getCheckoutSummary` |
| Negotiation request | Present as one open SKU set per client | `members.requestPrices` |
| Staff quote and close | Present, staff bearer only | `client.setPrice`, `client.closePriceRequest` |
| Company order list and detail | Present | `account.orders`, `account.order` |
| Shipment facts on detail | Present when a fulfillment shipment exists | `account.order` `tracking` |
| Tracking on the list, tracking URL, fulfillment status | Missing from shopper returns | Summary fields and `mapPortalOrderDetail` |
| Reorder into the cart | Present when the line has a slug | `reorderOrderAction`, `reorderPurchaseAction` |
| Reorder as a new company order at the company price | Missing | Cart write, then retail checkout |
| Routine cadence hint | Present as a computed pattern | `aggregatePurchasePatterns` |
| Routine purchase that places or pays a later order | Missing | No table, no cron, no shopper mutation |

## Fields a dashboard can read now

From `account.portal`, use `kind`, company `name`, `membership`, `practice`, `canEditPractice`, and `me`.

From `account.catalog`, use `pricing`, `request.status`, `request.requestedAt`, `request.skuCount`, and row `skuId`, `sku`, `title`, `slug`, `image`, `retailPrice`, `saved`, and `price`.

From `account.orders`, use the summary fields above. Do not expect tracking there.

From `account.order`, use the detail fields above. Build a tracking URL outside Convex. Do not read `PortalOrderDetail.shipments`.

From `account.team`, use the person fields above.

From `commerce.getCustomer`, use the person's billing and shipping. Do not present `ordersCount` or `totalSpent` as company figures. Company `orderStats` exists on `clients` and is not on `account.portal`.

From `members.status`, use onboarding `signup`, saved `{ skuId, savedAt }`, and the latest price request. `signup` is null unless this caller created the client.

Public listing fields for a product browser are `skuId`, `sku`, `title`, `slug`, `retailPrice`, `advertisedPrice`, `imageUrl`, `inStock`, and the stock counts. They are not company prices.

## Actions that are safe to keep

These shopper functions enforce the caller and are covered by the tests named below.

- Read `account.portal`, `account.orders`, `account.order`, `account.catalog`, `account.team`, `members.status`, `members.salespeople`, `commerce.getCustomer`, and `commerce.negotiatedPrices`.
- `members.join`, `members.saveProduct`, `members.unsaveProduct`, and `members.requestPrices`.
- `account.inviteUser` and `account.removeUser` for an approved company, with removal limited to people this caller invited.
- `commerce.saveAddresses` for this person's checkout addresses.
- `reorderOrderAction` and `reorderPurchaseAction` as cart writes. They are not purchases.
- `commerce.ensureCustomer` to claim or create this person's THS customer. It can also insert a domain `requested` link. It does not grant membership.

Do not call staff commands from the shop. Do not treat `commerce.listOrders` as the company history. Do not show a negotiated unit price on a pending or declined membership. Do not describe a subscribe line or a purchase pattern as an active schedule.

## Where things live

- Shopper auth wrapper. `packages/backend/convex/lib/access.ts`
- Company account queries and invite or remove. `packages/backend/convex/account.ts`
- Join, save, and price request. `packages/backend/convex/members.ts`
- Customer, addresses, and price read. `packages/backend/convex/commerce.ts`
- Price terms and membership choice. `packages/backend/convex/lib/clients.ts`
- Staff price and membership writes. `packages/backend/convex/clients.ts`
- Checkout record. `packages/backend/convex/fulfillment.ts` `acceptCheckout`
- Label facts. `packages/backend/convex/shipstation.ts` `recordLabels`
- Tables. `packages/backend/convex/schema.ts` for `clients`, `clientPrices`, `priceRequests`, `savedProducts`, `clientUserLinks`, `storefrontOrders`, `storefrontOrderLines`, `shipments`, `customerInvoices`
- Web token client. `apps/web/lib/convex/client.ts`
- Web account reads. `apps/web/lib/commerce/account.ts`
- Woo-shaped mapping and the buy-again walk. `apps/web/lib/commerce/queries.ts`
- Cadence math. `apps/web/lib/commerce/purchase-patterns.ts`
- Account and member server actions. `apps/web/app/actions/account.ts`, `apps/web/app/actions/members.ts`, `apps/web/app/actions/cart.ts`

## Gotchas

A client member's list hides their own orders that never received `clientId`. Detail can still open those rows when the customer id matches. Unverified checkout is the usual way that happens.

`getBuyAgainPatternsForCustomer` loads every company order before it can show 12 patterns.

`suggestFrequencyFromMedianDays` labels a long gap as monthly. The last branch does not return null.

`skus.by_sku` is a lookup index. `matchSku` uses `.first()`. Duplicate codes make the stored `skuId` on `storefrontOrderLines` whichever row comes first.

`account.order` `paid` treats storefront status `shipped` as paid even though `ORDER_STATUS` has no `shipped` key.

## Verification paths

Source tests, not executed in this pass.

- `packages/backend/convex/account.test.ts` covers portal frames, invite and remove authority, company order visibility, catalog price kinds, verified client linkage, and draft invoices.
- `packages/backend/convex/members.test.ts` covers join, save, one open price request, and staff close.
- `packages/backend/convex/clients.test.ts` covers who can read `commerce.negotiatedPrices`.
- `packages/backend/convex/access.test.ts` covers anonymous refusal, own-order isolation, null public wholesale, and no `cost` on shopper reads.
- `packages/backend/convex/commandBoundary.test.ts` covers the storefront and WMS bearer split.
- `apps/web/scripts/verify-purchase-patterns.ts` covers the cadence math on fixture purchases. It does not call Convex.
- `apps/web/scripts/verify-shipstation-unit.ts` covers `trackingUrlFor`. It does not read `account.order`.

`bun run test` in `packages/backend` runs the Convex tests. `bun run test` in `apps/web` runs the pattern and ShipStation scripts with the rest of the web suite.
