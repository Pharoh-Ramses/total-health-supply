# WMS-first architecture

The repo is a Turborepo. Convex is the database. Payload remains only as a
legacy catalog/CMS on the THS site until products are imported into Convex.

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

THS is one client storefront, not a special case. Other clinics pipe in their
own checkout and POST fulfillment orders. We invoice wholesale; they keep the
spread.

Provider-only SKUs never match `consumer_marketplace` channel policy. Who
implements the marketplace adapter is still open.

## Cutover

1. Convex + WMS + THS merchandising (this refactor)
2. Import Payload/Woo SKUs into Convex
3. Point the public catalog at Convex
4. Square checkout writes a WMS fulfillment order
5. Drop Payload commerce collections
