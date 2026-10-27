# WMS-first architecture

The repo is a Turborepo. Convex is the database. The THS storefront catalog
and checkout live in Convex. The WMS is the order hub: it owns SKUs,
inventory, orders, the ship-or-procure decision, procurement tasks, and
customer invoices.

```text
apps/web          THS storefront (Square) + /manage merchandising
apps/wms          SKUs, inventory, wholesale clients, orders
packages/backend  Convex schema + functions
```

## Ownership

| Concern | Owner |
| --- | --- |
| SKU identity, distribution class, warehouse on-hand / reserved | WMS / Convex |
| SKU string (QuickBooks match) and `qbOnHand` | WMS / Convex |
| Wholesale price per client | WMS / Convex |
| Client storefronts, packing-slip name | WMS / Convex |
| Retail price, promotions, sales | Each storefront (`apps/web` for THS) |
| Card payments (Square, etc.) | Each storefront — never the WMS |
| Orders, ship-or-procure, procurement tasks, customer invoices | WMS |
| Amazon / eBay / Walmart adapters | **Unassigned.** Policies exist; no APIs yet. Channel can be recorded on an order. |

The SKU string is the QuickBooks match. `qbOnHand` is the quantity the order
fork reads until a live QuickBooks API exists. `paymentStatus` on the
fulfillment order is `unpaid` or `paid`. An order channel is `ths`, `manual`,
`amazon`, or `walmart`.

THS is one client storefront (`storefronts.slug = "ths"`), not a special case.
Other clinics pipe in their own checkout and POST fulfillment orders. We
invoice wholesale; they keep the spread.

Provider-only SKUs never match `consumer_marketplace` channel policy. Who
implements the marketplace adapter is still open.

## Catalog and checkout

The public product API is Convex `storefronts.catalog` (and related listing
queries). `/manage` sets retail prices and promotions on those listings.
The public THS catalog shows every active listing as in stock. That display
is not the warehouse count. Warehouse on-hand and `qbOnHand` stay real.

Square checkout writes a `storefrontOrders` row, then submits a WMS
fulfillment order with channel `ths`. `paymentStatus` is `paid` when Square
reports `COMPLETED`, otherwise `unpaid`. Card capture stays on the storefront.

Homepage, practice, and legal copy are static in `apps/web/lib/content`.

## Orders

Submit matches each line by SKU string and splits it on `qbOnHand`. `shipQty`
is what can ship now; `procureQty` is the rest. A positive `shipQty` reserves
that quantity on the MAIN warehouse, which must have that much available,
and reduces `qbOnHand` by the same amount. A positive `procureQty` opens a
procurement task. The order is `reserved` when any line ships from stock,
otherwise `received`. Ship decrements warehouse on-hand (and the reserve)
for `shipQty`. Cancel releases that reserve, restores `qbOnHand`, and
cancels open procurement tasks.

The order stores ShipStation ids (`shipstationOrderId`,
`shipstationOrderKey`, `shipstationSync`) and `shipments` rows. A new
order schedules a ShipStation v2 shipment push. A label or fulfillment webhook writes those shipment
rows and marks the order shipped. Empty or unrelated webhook calls still
ack without changing the order.

QuickBooks writes — inventory adjustment, copying invoices and purchase
tasks — are later. Deep links use `qboItemId` when present.
