# Purchasing book

Grok candidate for the company account. The parent synthesis fills the synthesis section. This file does not pick a base.

## Problem

A clinic buyer opens the account to see what the company ordered and what it pays, then to set a repeat buy that charges their own card. The account still behaves like a WooCommerce settings menu. `account-navigation.ts` lists eight equal links. The overview in `app/(site)/account/page.tsx` leads with a next-step banner and three count cards, then a short order list. Products, prices, and buy-again sit on another page. That page calls `getBuyAgainPatternsForCustomer`, which pages `account.orders` and then calls `account.order` for every row.

The portal kind from `account.portal` is `signed_out_of_shop`, `no_client`, or `client`. Membership is `pending`, `approved`, or `declined`. Catalog price is `negotiated`, `requested`, or `none`, and negotiated prices are withheld until membership is approved. Those unions stay the source of truth.

Nothing in the backend stores a next run, pauses a charge, or places an order without a shopper at checkout. A cart line may carry `purchaseType: "subscribe"` and a frequency. That flag is a discount choice on one checkout. `POST /api/checkout/square/payment` requires a signed-in session and a non-empty cart, then `recordSquareOrder` calls `checkout.accept`. There is no runner. The site header and footer in `app/(site)/layout.tsx` stay as they are.

A separate Sol design owns the scheduler. This candidate owns the shop UI and the command contract that scheduler must satisfy. The web slice does not insert schedules, charge cards, or show stored runs that are not in the database.

## Usage

Pages stay server components. They pass already-parsed search params into one loader and render the result. They do not call Convex themselves.

```tsx
export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string; order?: string }>;
}) {
  const desk = await loadPurchasingDesk(await searchParams);
  return <PurchasingDesk desk={desk} focus="both" />;
}
```

`app/(site)/account/orders/page.tsx` uses the same loader with `focus="orders"`. `app/(site)/account/products/page.tsx` uses `focus="products"`. A buyer who opens an order number from email still hits the detail route.

```tsx
export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const sheet = await loadOrderSheet((await params).id);
  if (!sheet) notFound();
  return (
    <PurchasingDesk desk={sheet.desk} focus="orders">
      <OrderSheet sheet={sheet} />
    </PurchasingDesk>
  );
}
```

Auto-reorders is a route, not a third column on the book.

```tsx
export default async function AutoReordersPage() {
  const page = await loadAutoReorders();
  return <AutoReorderSheet page={page} />;
}
```

Until the scheduler exists, `loadAutoReorders` returns `kind: "not_built"`. The sheet still shows the setup form and an empty list. The submit control does not post.

## Shape

The account is a purchasing book. A teal spine, the company name, and two registers replace the WooCommerce sidebar and the count cards. Orders take the wider register. Products and prices take the other. On a narrow screen the orders register comes first, then the product register, and the masthead links wrap. Practice and team stay company links. Addresses, cards, and profile stay under You, because `saveAddresses` writes the shopper's `storefrontCustomers` row and `listShopperCards` reads that shopper's Square customer.

`loadPurchasingDesk` is the only read the book uses. For `signed_out_of_shop` and `no_client` it returns the gate and does not query orders or the catalog. For a client it runs three reads in parallel. `getAccountPortal` is already cached. `account.orders` is one page of summaries. `account.catalog` is one query. If `order` is set, it adds one `account.order`. It never calls `getBuyAgainPatternsForCustomer`, and it does not walk order lines to invent a cadence. Per foundational-thinking, that read set is the structure. A later map or cache is not required for the book.

The selected order expands in the orders register on a wide screen and links to `/account/orders/[id]` on a narrow screen. Tracking renders only `account.order.tracking`. `mapPortalOrderDetail` sets `shipments` to an empty array, so the sheet does not read that field. An empty tracking list says that no shipment is on the order.

Catalog rows render in three groups from the price union, in this order. Your price, then in review, then saved and not priced. The page does not recompute `shopperPrice`. Save and remove call `members.saveProduct` and `members.unsaveProduct`. Request pricing stays the existing `requestPricesAction`, shown only when membership is approved and at least one saved row has price `none`. Reorder on an order or a line stays `reorderOrderAction` and `reorderPurchaseAction`. Those add to the signed-in shopper's cart. A second click adds again. That stays cart behavior. It is not how a repeat order is placed.

### Desk types

```ts
type Desk =
  | { kind: "signed_out_of_shop" }
  | { kind: "no_client"; email: string }
  | {
      kind: "client";
      company: {
        name: string;
        membership: "pending" | "approved" | "declined";
      };
      me: { name: string; email: string };
      orders: {
        page: OrderRow[];
        cursor: string | null;
        nextCursor: string | null;
        selected: OrderSheet | null;
      };
      products: {
        groups: {
          negotiated: ProductRow[];
          requested: ProductRow[];
          none: ProductRow[];
        };
        request:
          | { kind: "hidden" }
          | { kind: "ready"; savedCount: number }
          | { kind: "open"; skuCount: number; requestedAt: number };
      };
    };

type ProductRow = {
  skuId: string;
  sku: string;
  title: string;
  slug: string | null;
  retailPrice: number | null;
  saved: boolean;
  price:
    | { kind: "negotiated"; unitPrice: number }
    | { kind: "requested" }
    | { kind: "none" };
};

type OrderSheet = {
  orderNumber: string;
  lines: Array<{
    title: string;
    sku: string;
    quantity: number;
    lineTotal: number;
    canReorder: boolean;
    purchaseId: string | null;
  }>;
  tracking: Array<{
    carrier: string | null;
    number: string | null;
    shippedAt: string | null;
  }>;
  invoiceHref: string;
  reorderOrderId: string | null;
};
```

`signed_out_of_shop` links to `/sign-in`. `no_client` links to `/welcome` and shows the portal email. Pending and declined render a status line above both registers and still show orders and saved products. Negotiated prices and the pricing request stay absent unless the server sent them. The copy matches `portal-frame.tsx`. Approval comes first. Invites and negotiated prices wait.

`app/(site)/account/loading.tsx` shows two register skeletons. `error.tsx` keeps a `role="alert"` and calls `reset`. The installed `ErrorInfo` type also has `unstable_retry`. The existing account error file already compiles against `reset`, so this slice does not rename it.

Company links and personal links live in one module, `account-navigation.ts`. The masthead reads those two arrays. There is not a third hand-written menu.

### Auto-reorder contract

An auto-reorder is a standing instruction owned by one shopper. It is not a company object and it is not a cart subscribe line. The owner chooses listed products and quantities, a cadence of `weekly`, `biweekly`, or `monthly`, a start date, their own saved card, their own ship-to snapshot, a maximum per-order total, and an explicit recurring authorization. On each due date the scheduler charges that card and records a normal warehouse order. Pause, resume, and cancel are owner commands. Teammates do not see the card, the address, or the instruction. They see the resulting storefront order on the company register, with `placedBy` as it works today.

The shopper-facing page is `AutoReorderPage`.

```ts
type IsoDate = string & { readonly __brand: "IsoDate" };
type AutoReorderId = string & { readonly __brand: "AutoReorderId" };
type Cadence = "weekly" | "biweekly" | "monthly";

type Attention =
  | { kind: "card_missing" }
  | { kind: "card_expired" }
  | { kind: "charge_declined"; at: number }
  | { kind: "over_max"; pricedTotal: number; max: number }
  | { kind: "not_listed"; sku: string }
  | { kind: "membership_blocked" }
  | { kind: "payment_unavailable" }
  | { kind: "address_invalid" }
  | { kind: "fulfillment_held"; orderNumber: string };

type AutoReorder = {
  id: AutoReorderId;
  lines: Array<{ skuId: string; sku: string; title: string; quantity: number }>;
  cadence: Cadence;
  startOn: IsoDate;
  nextRunOn: IsoDate | null;
  card: { brand: string; last4: string; expMonth: number; expYear: number };
  shipToLines: string[];
  maxPerOrder: number;
  authorization: { acceptedAt: number; termsVersion: "auto-reorder-2026-11-12" };
  status:
    | { kind: "active" }
    | { kind: "paused" }
    | { kind: "canceled"; canceledAt: number }
    | { kind: "attention"; attention: Attention };
};

type AutoReorderPage =
  | { kind: "signed_out_of_shop" }
  | { kind: "no_client"; email: string }
  | { kind: "not_built"; form: AutoReorderForm }
  | {
      kind: "ready";
      membership: "pending" | "approved" | "declined";
      rows: AutoReorder[];
      form: AutoReorderForm;
    };

type AutoReorderForm = {
  canSubmit: boolean;
  block:
    | null
    | "not_built"
    | "membership_pending"
    | "membership_declined"
    | "no_card"
    | "no_address"
    | "nothing_listed";
  products: Array<{ skuId: string; sku: string; title: string; priceLabel: string }>;
  cards: Array<{ choice: string; brand: string; last4: string; expMonth: number; expYear: number }>;
  shipToLines: string[] | null;
};
```

`choice` is an opaque key the server action resolves to an `OwnedCardId` after `ownedCard`. The browser list does not need the Square id stored on the instruction. Display uses brand, last four, and expiry, which `SavedCard` already has.

Commands, once the scheduler exists:

```ts
createAutoReorder(input: {
  requestId: string;
  lines: Array<{ skuId: string; quantity: number }>;
  cadence: Cadence;
  startOn: IsoDate;
  cardChoice: string;
  maxPerOrder: number;
  recurringAuthorization: true;
}): Promise<MemberResult<{ id: AutoReorderId }>>;

pauseAutoReorder(id: AutoReorderId): Promise<MemberResult<null>>;
resumeAutoReorder(id: AutoReorderId): Promise<MemberResult<null>>;
cancelAutoReorder(id: AutoReorderId): Promise<MemberResult<null>>;
```

`createAutoReorder` refuses unless membership is approved, every line is an active listing, quantity is an integer of at least 1, the card is owned by this shopper, the ship-to snapshot passes `validateCheckoutAddress`, `maxPerOrder` is greater than zero, and `recurringAuthorization` is true. The same `requestId` returns the same instruction. A second pause stays paused. A second resume stays active. A second cancel stays canceled. Cancel is terminal. Resume from `attention` retries the open occurrence. It does not skip ahead. Per make-operations-idempotent, one occurrence charges at most once. The runner's idempotency key is the instruction id plus `nextRunOn`.

The runner prices the lines the way a one-time checkout prices them for this shopper, with `purchaseType: "one_time"`. It does not call `applySubscribeAndSaveDiscount` and it does not read `getNextDeliveryDate`. If the priced total is above `maxPerOrder`, or a line is no longer listed, or the card is missing or expired, or the address fails validation, or membership is not approved, or Square is not configured, it writes `attention` and does not charge. A declined charge writes `charge_declined` and does not record an order. A captured charge records through `checkout.accept`, the same command `recordSquareOrder` uses, with the ship-to snapshot and normal warehouse fulfillment. If that accept is held for staff, the order still exists and the instruction shows `fulfillment_held`. The runner does not call `POST /api/checkout/square/payment`, because that route depends on a browser session and the cart cookie.

The ship-to on the instruction is a snapshot taken at create or at an explicit edit. Editing the profile address does not retarget a charge. Changing lines, quantity, cadence, start date, card, address, or max requires a new authorization timestamp, because the consented purchase changed.

Today's page is `not_built`. It may call `listShopperCards` and read the shopper's saved shipping address so the form can show real choices. It must not insert a row, tokenize a card, or display a next run. The masthead says auto-reorders are not running and links to the route. After `kind: "ready"`, the masthead counts only returned rows in `attention`. Zero rows is an empty list, not a sample schedule.

### Modules

`apps/web/lib/commerce/purchasing-desk.ts` owns the desk parse. Convex results become `Desk` and `OrderSheet` there. Pages and components do not import `FunctionReturnType` for this UI.

`apps/web/lib/commerce/auto-reorders.ts` owns `loadAutoReorders` and the form parse. `apps/web/app/actions/auto-reorders.ts` will own the four commands when the backend exists. Until then the module exports no writer.

`apps/web/components/account/purchasing-desk.tsx` renders the book, the gates, and both registers. `order-sheet.tsx` renders lines, invoice, tracking, and the existing reorder buttons. `auto-reorder-sheet.tsx` renders the setup form and the instruction list. `company-masthead.tsx` renders the company name, membership, company links, and You links.

Existing islands stay the writers. `RequestPricing`, the save control, and `ReorderButton` do not gain a second implementation. Per laziness-protocol, the book does not wrap them.

The public functions hide portal branching, the parallel reads, the price grouping, the membership gate on the pricing request, and the `not_built` hold. Callers pass a focus and render. Per boundary-discipline, price checks and card ownership stay at the command boundary. The React components trust `Desk` and `AutoReorder`.

Per separate-before-serializing-shared-state, the cart and the standing instruction are per shopper. The company catalog and the order register are shared reads. Two buyers do not write one cart or one card authorization. Company saves stay on `savedProducts` through the existing unique client and SKU lookup. This slice adds no second save path.

### What this slice does not do

It does not add a Convex table, a cron, or a Square charge. It does not treat observed order gaps as a schedule. It does not put tracking on the order list. It does not share a card or an address with the company. It does not restyle the storefront chrome. It does not apply the Subscribe and Save percent.

## Synthesis decision

Left for the parent. This file is the Grok candidate only.

## Tradeoffs accepted

- We accept a separate auto-reorder route in exchange for keeping orders and prices on the book, and for keeping a personal charge off the company list.
- We accept dropping `getBuyAgainPatternsForCustomer` from account pages in exchange for a summary that does not fan out to every order.
- We accept an empty auto-reorder list in the first web slice in exchange for not showing a run, a next date, or a charge that the database cannot perform.
- We accept one-time checkout pricing on each run in exchange for not inventing a standing discount the shopper did not authorize on that instruction.
- We accept a ship-to snapshot in exchange for a later profile edit not changing what the card will pay to ship.
- We accept that cart reorder can add the same lines twice in exchange for not overloading that button into a charged order.

## Alternatives considered

The WooCommerce sidebar, plus a schedules card on the overview, loses. The buyer still leaves the order list to see prices. The card would be a count with nowhere to authorize a charge. The page would keep assembling portal, orders, catalog, and the pattern walk. The interface is wide and hides little.

One scrolling dashboard with statistic cards, both tables, and a calendar loses. The cards repeat facts the registers already show. A calendar reads as runs that are not stored. The personal card authorization would sit in the company order column, so a teammate could see or edit another person's charge. That alternative exposes more policy to the page and hides less behind the loader.

Treating `purchaseType: "subscribe"` as the auto-reorder loses. The flag selects a cart discount and a checkout checkbox in `square-card-form.tsx`. The payment route then requires the live cart. Pause, a max total, a start date, and an off-session charge do not fit that line. Reusing it would give two meanings to one field. Per model-the-domain, the standing instruction is its own status union.

## Open questions and risks

Should a successful auto-reorder also take the Subscribe and Save discount? The default in this contract is no. The existing terms in `lib/cart/subscribe.ts` belong to a cart checkout, and this instruction authorizes a normal priced order. Say so if the discount should apply, and the terms version has to change with it.

Which clock names the run date? The UI sends a date, not a timestamp. The scheduler should document one zone. This contract does not guess it.

Can two overlapping creates for the same SKUs both charge? Yes, if the shopper confirms two instructions. The contract does not merge them. Say so if one company should be limited to one active instruction per SKU.

`checkout.accept` can hold a paid order for staff. The contract surfaces that as `fulfillment_held` after the charge. If the warehouse should block the charge instead, the scheduler has to refuse before Square, and the attention kind should be added before any charge.

The installed Next error docs name `unstable_retry`, and `ErrorInfo` still includes `reset`. Confirm the prop against the type the account error file sees when the shell is restyled.

## Next implementation step

Add `loadPurchasingDesk`, render the two registers on `/account`, and add `/account/auto-reorders` as `not_built` with the setup form and an empty list that does not submit.
