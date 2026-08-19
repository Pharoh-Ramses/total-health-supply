# WMS-first architecture

Proposal: stop stretching Payload into inventory, marketplaces, and
white-label fulfillment. Make a warehouse management system the system of
record for catalog, stock, and orders. The Total Health Supply site becomes a
selling channel that reads products over an API.

This is a planning document, not an implementation.

## Why this split

The original request (Amazon / eBay / Walmart listings, OTC vs provider-only,
partner white-label fulfillment, QBO inventory) is warehouse and channel work.
It does not belong in a CMS.

Today Payload is doing three jobs:

| Job | What lives there now | Fit |
| --- | --- | --- |
| Marketing CMS | Homepage, practice solution pages, legal pages, contact form | Acceptable, already has code fallbacks |
| Catalog + commerce DB | ~68k products, customers, orders, purchases, subscriptions, memberships | Accidental ERP |
| Warehouse | `stockStatus` / `stockQuantity` on the product document; real stock in QuickBooks Online | Wrong tool |

A WMS needs locations, receiving, allocations, picks, packs, channel
eligibility, and available-to-promise. Payload collections can store those
fields, but the admin, concurrency model, and Vercel/serverless runtime are
built for editors, not a warehouse floor.

ShipStation already prints labels for paid Square orders. That is a shipping
station, not an inventory system of record. QBO is accounting. Neither should
own ATP.

## Target shape

```text
  Amazon    eBay    Walmart    Partner sites    THS Next.js site
     \        \        \            |                 |
      \        \        \           |                 |
       v        v        v          v                 v
                    Channel adapters
              (eligibility + feeds + orders)
                          |
                          v
                 +------------------+
                 |   THS WMS        |  system of record
                 |  catalog         |
                 |  inventory / ATP |
                 |  orders / partners
                 |  pick / pack / ship
                 +--------+---------+
                          |
           +--------------+--------------+
           v                             v
     QuickBooks Online              ShipStation
     (invoices, COGS)               (labels, tracking)
```

One catalog. Many channels. Inventory decrements once.

The THS site does not query Payload for products. It calls the WMS catalog
API the same way a partner site would, with a `storefront` channel scope.

## What the WMS owns

### Catalog

SKU is the durable key. WooCommerce IDs stay as legacy aliases until they
age out.

Each item carries:

- Identity: SKU, title, description, images, brand, categories, dimensions
- **Distribution class:** `otc` | `provider_only` | `unclassified`
- Sellable flag, status, prices (list + optional channel overrides)
- QBO item mapping (for accounting sync, not stock truth)

`unclassified` items do not leave the building. They can sell on the THS
storefront only after a human (or a trusted inference pass) sets a class.

### Inventory

Operational stock lives here, not in QBO and not on the product CMS document.

- Locations (warehouse, bin, virtual / in-transit)
- On-hand, reserved, incoming
- Available to promise = on-hand − reserved (per location, then summed)
- Movement ledger: receive, reserve, release, pick, ship, adjust, count
- Optional lots / expiry later (medical inventory will need this)

QBO continues to see item receipts, invoices, and adjustments as accounting
events. It is a downstream consumer.

### Channels

A channel is a sales surface plus rules, not a copy of the catalog.

| Channel | Type | OTC | Provider-only |
| --- | --- | --- | --- |
| THS storefront | owned | yes | yes |
| Amazon | consumer marketplace | yes | no |
| eBay | consumer marketplace | yes | no |
| Walmart | consumer marketplace | yes | no |
| Named partner | white-label | configurable | configurable |

Consumer marketplaces never receive `provider_only` SKUs. That rule is
enforced in the WMS, not in each marketplace plugin.

Listings are projections: `sku + channel → remote id, sync status, last
error`. Marketplace APIs (SP-API, eBay, Walmart Marketplace) are adapters
behind that projection. Do not build those adapters until the catalog,
eligibility, and ATP APIs are stable.

### Orders and white-label fulfillment

Every paid order lands in the WMS, regardless of origin:

- THS site / Square
- Marketplace
- Partner API (partner already charged their customer)

Partner flow:

1. Partner pulls a channel-scoped catalog (and stock) from the WMS
2. Partner sells on their own site under their brand
3. Partner POSTs an order (`externalOrderId`, ship-to, SKUs, qty)
4. WMS reserves stock, creates a pick, ships white-label
5. Packing slip and label show the partner's storefront name; THS stays
   internal (ShipStation store / custom fields / packing-slip template)
6. Tracking returns to the partner via API or webhook

Idempotency key is `partner + externalOrderId`.

### Operator UI

A real WMS UI, not Payload admin:

- Receiving and adjustments
- Pick / pack queues (ShipStation can still print the label)
- Channel listing status
- Partner accounts and API keys
- Classification queue for `unclassified` SKUs

This app should run as a long-lived service (container / VM), not as a
Vercel serverless function. Warehouse scans, webhooks, and jobs need that.

## What the THS site becomes

Keep the Next.js storefront. Change what it talks to.

**Stays in this repo**

- Catalog / search / PDP UI
- Cart, Square checkout, Clerk auth
- Account portal chrome
- Practice landing pages, contact, legal (already have git defaults)
- SEO, sitemap, redirects

**Moves to WMS APIs**

- Product list, product detail, search index source
- Stock and ATP
- Order create after Square payment
- Order history, buy-again, subscriptions as commerce data
- Customer ship-to addresses if they must stay tied to fulfillment

**Leaves Payload**

- `products`, `product-categories`, `brands` as the catalog
- `orders`, `purchases`, `customers` as the commerce DB
- Using Payload as a WMS (channel collections, inventory ledgers, partner
  keys) — do not start that path

Marketing content does not need a CMS on day one. Homepage, practice
solutions, and legal already have in-repo defaults
(`lib/payload/homepage-defaults.ts`,
`lib/payload/practice-solution-defaults.ts`, `content/legal/`). Payload is
an overlay. When commerce is gone, the overlay can shrink to “edit copy in
git” or a much smaller CMS later. That decision is independent of the WMS.

## Public APIs (WMS)

These are the contracts the site and partners share. Channel scope changes
the SKU set, not the shape.

```http
GET  /v1/catalog/products?channel=storefront|amazon|ebay|walmart|{partner}
GET  /v1/catalog/products/{sku}
GET  /v1/inventory?sku=...
POST /v1/orders                  # THS checkout and partner intake
GET  /v1/orders/{id}
POST /v1/orders/{id}/cancel
```

Partner auth: bearer API key, hashed at rest.

Catalog payloads should look like the storefront already uses
(`ProductListItem` / `ProductDetail` in `lib/payload/types.ts`): SKU, slug,
title, price, images, stock status, variations. The site mapper becomes an
HTTP client instead of a Payload `find`.

## Buy vs build

Build the **domain** (eligibility, ATP, partner intake, QBO as accounting,
channel projections). Do not build a carrier-rating, wave-planning, or
hardware-terminal product unless the warehouse actually needs it.

ShipStation stays as the label printer until that is the bottleneck.
Replacing it is a later decision.

Off-the-shelf WMS products (ShipHero, Extensiv, Cin7, etc.) can own bins
and picks. They rarely understand OTC vs provider-only or white-label
partner catalogs without a layer we still have to write. If a vendor is
evaluated, the test is: can it be the inventory ledger while we still own
channel rules and the partner API?

Default recommendation: **build a focused THS WMS** in the stack the team
already runs (TypeScript, Postgres), deploy it as its own service, keep
ShipStation and Square, demote QBO from inventory source of truth.

## Migration (no big-bang)

The store is live. Do not freeze merchandising for a rewrite.

1. **Freeze Payload as commerce.** No new channel, partner, or inventory
   collections on Payload. New work goes into the WMS service.
2. **Stand up the WMS catalog.** Import from current Payload/Woo export.
   Add distribution class. Infer OTC vs provider-only from category slugs
   (`over-the-counters-drugs`, `prescription-drugs`, …) into a review
   queue — do not auto-list inferred Rx on Amazon.
3. **Inventory ledger with a QBO backfill.** One default location. On-hand
   seeded from QBO (and/or Payload `stockQuantity`) once, then WMS is
   truth. Nightly QBO reports become reconciliation, not the live count.
4. **Storefront reads catalog from WMS.** Payload products become a
   fallback, then go dark. Search can keep the current UI.
5. **Storefront writes orders to WMS.** Square payment success already
   records an order and pushes ShipStation; point that write at the WMS.
   Account order history follows.
6. **Partner catalog + order API.** White-label packing via ShipStation
   store / custom fields.
7. **Marketplace adapters** for Amazon, eBay, Walmart, OTC-only.
8. **Remove Payload commerce collections** and the `/admin` coupling to
   catalog. Marketing CMS last, optionally never.

Each step is shippable. Channel expansion waits until step 5 at least —
otherwise every marketplace fights a catalog that is still forked.

## What we will not do in this repo next

- Add Payload collections for sales channels, listings, warehouses, or
  partner API keys
- Call Amazon / eBay / Walmart APIs from the Next.js app
- Treat QBO as the live stock service
- Duplicate the 68k-product catalog into another CMS

## Open decisions

- New repo vs `apps/wms` in this monorepo (service boundary matters more
  than git boundary)
- Where the WMS is hosted (must be always-on)
- How hard to infer distribution class vs requiring merchandising review
- Whether partner provider-only access requires a license/attestation
  record before the first catalog pull
- Keep ShipStation packing slips vs printing from the WMS later
