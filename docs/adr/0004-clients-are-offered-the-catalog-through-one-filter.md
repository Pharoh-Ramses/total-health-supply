# Clients are offered the catalog through one filter

Staff used to publish each product to the THS website by hand, so a priced product could still be missing from the shop. Now the WMS offers its catalog to each client connection through one filter, `clientOffers` in `packages/backend/convex/lib/listings.ts`. A storefront lists every SKU its client is offered that has a retail price above zero. A listing's `active` flag is derived from that rule and never set directly. The THS storefront is one of these client connections. Its client lists OTC and provider-only products, so it is offered every active classified SKU.

Per-product publishing is gone. A product leaves the shop when it becomes a draft, is archived, or has no price. A future per-client product filter goes in `clientOffers`, and `migrations.convergeListings` applies a changed rule to existing listings.
