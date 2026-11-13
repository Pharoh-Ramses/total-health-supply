# Client account portal

Status: implemented, verified on dev; production rollout pending

## Goal

A client user who finished onboarding runs the whole relationship with Total Health Supply from `/account`. They see the client's orders and print an invoice for any of them. They keep the products they buy, see the negotiated price on each, and ask for prices on more. They see who else orders for the client and invite a colleague. They keep their shipping and billing address and the cards they pay with.

## What exists

- `/account` in `apps/web/app/(site)/account` is built around one shopper, not their client. Orders come from `commerce.listOrders`, which reads `storefrontOrders.by_clerk`, so a claimed WooCommerce buyer sees none of their history and a colleague's orders never show.
- `getMembershipsForCustomer` and `getSubscriptionsForCustomer` in `apps/web/lib/commerce/queries.ts` return `[]`. The Memberships and Subscriptions pages and overview summaries render nothing real.
- `/account/practice` (onboarding PR #73) shows membership status, saved products, and the price request. `/welcome?edit=1` edits the practice details for the person whose signup created the client.
- `/account/addresses` only displays the customer's `billing` and `shipping`. `commerce.saveAddresses` already writes them, and checkout pre-fills from them.
- `members.saveProduct`, `members.unsaveProduct`, and `members.requestPrices` are the shopper writes for saved products and the price request. `commerce.negotiatedPrices` reads the client's prices through `termsOf` and `shopperPrice` in `convex/lib/clients.ts`.
- `clients.linkEmail` links an email to an approved client. Staff invite through it with `via: "invite"`, and the WMS then sends a Clerk invitation (`apps/wms/lib/client-invite.ts`).
- `customerInvoices` hold staff-issued invoices per fulfillment order. A storefront order links to its fulfillment order through `fulfillmentOrderId`.
- Checkout charges a one-time Square card token through `app/api/checkout/square/payment/route.ts`. Nothing stores a card.

## Language

Change **Client user** in `GLOSSARY.md`. The sentence "Staff link one by invite or by approving a request from a shopper whose email domain matches the client, and staff can remove one." becomes "Staff link one by invite or by approving a request from a shopper whose email domain matches the client, and staff can remove one. A client user can also invite someone to an approved client, and can remove only the people they invited."

**Invoice** in the portal is the printable record of one storefront order. When staff issued a `customerInvoices` row for its fulfillment order, the printout carries that invoice number. Otherwise it carries the order number. No new glossary term.

## Data shape

No schema change. Every shopper read resolves the shopper's client once, with `shopperClientId` (first membership), and every read and write below is scoped to it.

New module `packages/backend/convex/account.ts`, all `shopperQuery` / `shopperMutation`:

```ts
// The portal's frame. Every page branches on `kind` once.
account.portal: () =>
  | { kind: "signed_out_of_shop" }                    // no THS customer row yet
  | { kind: "no_client"; email: string }              // onboarding not done
  | { kind: "client";
      client: { name: string; membership: "pending" | "approved" | "declined";
                practice: { address: …; phone: string; licenseNumber: string; licenseState: string } | null;
                canEditPractice: boolean };            // signup creator only, per members.status
      me: { email: string; name: string } }

// One row per order, newest first, paged with Convex pagination.
// Source: storefrontOrders.by_client_created for the client, and by_customer for the
// shopper's own orders when they have no client. An order is visible to a shopper
// when order.clientId is their client or order.customerId is their customer row.
account.orders: ({ paginationOpts }) => PaginationResult<{
  _id; orderNumber; createdAt; status; total; currency; itemCount;
  placedBy: { name: string; email: string; isMe: boolean };
  invoiceNumber: string | null }>

// Same visibility rule. Adds lines, addresses, tracking, and the invoice header.
account.order: ({ orderId }) => null | {
  …summary fields; lineItems; billing; shipping; receiptUrl; paymentMethodTitle;
  paid: boolean;
  invoice: { number: string; issuedAt: number | null; staffIssued: boolean };
  client: { name: string } | null }

// One row per SKU in saved ∪ priced ∪ open-request, so "products" and "prices" are one list.
account.catalog: () => {
  pricing: "approved" | "pending" | "declined";
  request: null | { status: "open" | "closed"; requestedAt: number; skuCount: number };
  rows: Array<{
    skuId; sku: string; title: string; slug: string | null; image: string | null;
    retailPrice: number | null;          // null when not listed
    saved: boolean;
    price:
      | { kind: "negotiated"; unitPrice: number }   // shopperPrice says it is below retail
      | { kind: "requested" }                        // in the open request, no price yet
      | { kind: "none" } }> }

// The client's users, from clientUsers(), seen by one of them.
account.team: () => Array<{
  email; name; signedIn: boolean; isMe: boolean;
  joined: { via: "invite" | "request" | "staff" | "signup" | "order_history"; at: number | null };
  canRemove: boolean }>                 // linked via "invite" with status.by === shopper.clerkUserId

account.inviteUser: ({ email }) => { email: string; already: boolean }
  // requireMember; refuse "no_membership" unless approved; mailbox() parses;
  // linkEmail(ctx, { userId: shopper.clerkUserId }, clientId, email, "invite"). Idempotent.
account.removeUser: ({ email }) => null
  // refuse "forbidden" unless that link is linked, via "invite", by this shopper.
  // unlinkEmail writes "removed".
```

`commerce.listOrders` and `commerce.getOrder` lose their callers in the new storefront, but remain available for the currently deployed storefront during rollout. Remove them after the new storefront has been promoted. Their existing shopper authorization stays covered by tests.

Payments use no Convex storage. Each shopper's cards live on a Square customer whose `referenceId` is their Clerk user id. `apps/web/lib/square/cards.ts` finds that customer by `referenceId`, or creates it with idempotency key `ths-customer-<clerkUserId>`. A card id is only ever charged or disabled after `cards.get` shows its `customerId` is that customer.

## Portal

`AccountNav` is a table, one row per section:

| Route | Label | Contents |
| --- | --- | --- |
| `/account` | Overview | Client name and membership state, the next thing to do (pending approval, request pricing, invite a colleague), recent orders, counts linking to each section. |
| `/account/orders` | Orders | The client's orders with who placed them, paged. Each row links to detail and to its invoice. |
| `/account/orders/[id]` | (detail) | Lines, addresses, tracking, reorder, "Print invoice". |
| `/account/orders/[id]/invoice` | (print) | Letter-size invoice. Site chrome hidden under `print:`. A Print button calls `window.print()`. |
| `/account/products` | Products & pricing | `account.catalog` as one table with price state per row. Search the catalog to save more products. "Request pricing on N products" when any row is `none`. "Ordered before" list from the existing buy-again patterns with add to cart. |
| `/account/practice` | Practice | Practice details and membership. Edit link for the signup creator. |
| `/account/team` | Team | `account.team`, invite form, remove for people you invited. |
| `/account/addresses` | Addresses | Editable shipping and billing through `commerce.saveAddresses`. |
| `/account/payments` | Payment methods | Saved cards with brand, last four, expiry. Add with the Square card form. Remove with confirm. |
| `/account/settings` | Profile & security | Unchanged. |

Deleted: `memberships`, `subscriptions`, `patterns`, and `buy-again` pages, the stub queries behind them, and their overview summaries. Buy again moves into Products.

Each page renders one of three frames from `account.portal`. No client means a card that sends the person to `/welcome`. A pending membership shows the section with prices and invites disabled and says why.

Checkout lists the shopper's saved cards above the card form. Choosing one posts `cardId` instead of `sourceId`. The payment route verifies ownership, then calls `payments.create({ sourceId: cardId, customerId })`.

## Verification

- Backend. `convex-test` cases in `convex/account.test.ts`. A colleague's order shows and a stranger's does not. `account.order` refuses another client's order. The catalog row states. Invite refuses a pending client and links on an approved one. Remove refuses someone you did not invite. `bun run lint` and `bun run test` in `packages/backend`. Deploy to dev with `npx convex dev --once`.
- Shop. Typecheck, lint, tests. A browser pass against dev Convex and Clerk dev keys covers every nav row, the invoice print preview, invite and remove, address save, and adding and removing a sandbox card.

## Rollout

The backend PR merges first, and the WMS build deploys it to prod Convex. Confirm with `npx convex function-spec --prod` before merging the shop PRs.

## Out of scope

A client address book shared across users. Choosing among several clients. Charging negotiated prices at checkout. Paying an unpaid order from the portal. Emailing invoices.
