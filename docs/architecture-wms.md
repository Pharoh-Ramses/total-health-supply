# WMS-first architecture

The repo is a Turborepo. Convex is the database. The THS storefront catalog
and checkout orders live in Convex; the WMS owns SKUs, inventory, and
fulfillment.

```text
apps/web          THS storefront (Square) + /manage merchandising
apps/wms          SKUs, inventory, wholesale clients, fulfillment
packages/backend  Convex schema + functions
```

## Ownership

| Concern | Owner |
| --- | --- |
| SKU identity, distribution class, on-hand / reserved | WMS / Convex |
| Wholesale price per client | WMS / Convex |
| Client storefronts, packing-slip name | WMS / Convex |
| Retail price, promotions, sales | Each storefront (`apps/web` for THS) |
| Card payments (Square, etc.) | Each storefront — never the WMS |
| Fulfillment orders after the customer has paid | WMS |
| Amazon / eBay / Walmart adapters | **Unassigned.** Policies exist; no APIs yet. |

THS is one client storefront (`storefronts.slug = "ths"`), not a special case.
Other clinics pipe in their own checkout and POST fulfillment orders. We
invoice wholesale; they keep the spread.

Provider-only SKUs never match `consumer_marketplace` channel policy. Who
implements the marketplace adapter is still open.

## Catalog and checkout

The public product API is Convex `storefronts.catalog` (and related listing
queries). `/manage` sets retail prices and promotions on those listings.
Square checkout writes a `storefrontOrders` row, then submits a WMS
fulfillment order.

Homepage, practice, and legal copy are static in `apps/web/lib/content`.

## Staff auth

`/manage` and `apps/wms` require a Clerk session plus a staff allowlist
(`STAFF_EMAILS` / `STAFF_CLERK_USER_IDS`, or a Clerk session-token `role` of
`staff`/`admin`). Map `{{user.public_metadata.role}}` onto that JWT claim if
you store the role in Clerk public metadata — `currentUser().publicMetadata`
is not a Convex identity field. Convex functions that mutate merchandising, inventory, SKUs,
clients, or fulfillment (except checkout `fulfillment.submit`) call
`requireStaff()` using `ctx.auth.getUserIdentity()`. The public catalog and
Square checkout stay unauthenticated.

The allowlist fails closed: if it is empty and the identity has no staff role,
staff APIs throw.
