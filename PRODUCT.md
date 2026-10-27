# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Register

brand

## Users

Healthcare procurement staff, clinic administrators, and facility buyers ordering medical supplies. They work under time pressure — often at a desk or counter with a purchase order in hand — and need to find the right SKU quickly among tens of thousands of products. Secondary users include small-practice clinicians and care coordinators restocking exam rooms.

Warehouse operators use the WMS (`apps/wms`). They track SKUs, on-hand stock, wholesale clients, fulfillment orders, purchasing, and channel policy. Their job is to sell to client storefronts at wholesale and fulfill the shipment: split each order into what can ship from stock and what must be procured.

Merchandisers use `/manage` on the THS storefront (`apps/web`). They set that storefront’s retail prices, active listings, and promotions. They do not own SKUs or wholesale cost. Other clinics are expected to run their own storefronts the same way. THS is one client storefront (`storefronts.slug = "ths"`), not a special case.

## Product Purpose

Total Health Supply is a B2B/B2C medical supply ecommerce storefront. Products come from the WMS catalog in Convex. Success means a buyer can search by SKU or product name and reach the correct item in seconds, with clear pricing, stock status, and category navigation. The site must feel trustworthy and operationally precise — not flashy, not cluttered.

The same system is the warehouse and the THS merchandising desk. Success for warehouse operators means an order is split correctly between stock that can ship now and quantity that must be purchased. Success for merchandisers means the public catalog shows the retail price, listing status, and promotions they set.

## Positioning

Total Health Supply is WMS-first. Each wholesale client runs their own storefront, takes payment, and sets retail. The warehouse sells to those clients at wholesale and ships, white-label when asked. A storefront-only medical catalog does not own SKUs, warehouse quantities, or that ship-or-procure split.

## Operating Context

- Buyers search the public THS catalog by SKU or product name, then check out with Square on `apps/web` (http://localhost:3000 in local dev).
- Merchandisers work retail listings and promotions at `/manage`.
- Warehouse staff work Overview, SKUs, Inventory, Clients, Orders, Purchasing, and Channel policy in `apps/wms` (http://localhost:3001 in local dev).
- Orders, inventory, clients, listings, and promotions share one Convex backend (`packages/backend`).
- The public THS catalog shows every active listing as in stock. That label is listing status, not the warehouse count. Warehouse on-hand and QuickBooks on-hand stay the fulfillment numbers.
- A new fulfillment order schedules a ShipStation shipment push. Label and fulfillment webhooks write shipment rows.
- Marketplace adapters for Amazon, eBay, and Walmart are unassigned. Channel policy exists in Convex, and an order can record a channel. No marketplace APIs are called.

## Capabilities and Constraints

- Storefront: catalog, search, cart, Square checkout, account (orders, addresses, buy again, memberships, subscriptions), contact, practice solutions, and legal pages. Card capture stays on the storefront.
- Merchandising: retail price and active flag per SKU, plus promotions. Wholesale cost still comes from the WMS.
- WMS: SKU identity, inventory levels, wholesale clients and wholesale price, packing-slip name, fulfillment submit, purchasing, and channel policy. Provider-only SKUs do not match consumer-marketplace channel policy. The WMS does not take card payments.
- Order submit matches each line by SKU string and splits it on QuickBooks on-hand into `shipQty` and `procureQty`.
- Open: Amazon, eBay, and Walmart adapters are not assigned.
- Open: live QuickBooks writes (inventory adjustment, invoices, purchase tasks) are later. Until a live QuickBooks API exists, `qbOnHand` is the quantity the order fork reads.

## Brand Personality

**Precise · Calm · Capable**

Voice is direct and professional. The interface conveys clinical confidence without cold sterility — organized like a well-run supply room, not a hospital brochure. Copy is short, factual, and action-oriented.

## Anti-references

- Generic "medical blue gradient + stock photo of doctor" healthcare marketing sites
- Amazon-style dense grids with visual noise and aggressive upsells
- SaaS dashboard aesthetics (sidebar nav, metric cards, purple accents)
- Warm cream/beige editorial palettes that read as AI-generated wellness
- Cluttered mega-menus and carousel-heavy homepages

## Design Principles

1. **Find first** — Search and SKU lookup are primary actions, not afterthoughts. Every screen supports the path to the right product.
2. **Clarity over decoration** — Information hierarchy beats visual flair. White space and typographic rhythm do the heavy lifting.
3. **Trust through precision** — Accurate stock status, SKUs, and pricing displayed prominently. No ambiguity.
4. **Speed is UX** — Perceived performance matters as much as visual polish. Instant search feedback, minimal layout shift.
5. **Restrained color** — Brand color signals action and status; neutrals carry the catalog.

## Evidence on Hand

- Logo: `apps/web/public/ths-logo.svg`. Favicons and the web manifest live under `apps/web/app` and `apps/web/public`.
- Homepage, practice-solution, and legal copy are static in `apps/web/lib/content` and `apps/web/content/legal`.
- Practice photos: `apps/web/public/images/practices`.
- Product structure: `README.md` and `docs/architecture-wms.md`.
- Homepage testimonials, partner names, and stat lines in `apps/web/lib/content/homepage-defaults.ts` are site copy. Do not treat them as verified customer evidence, and do not invent additional quotes, customers, benchmarks, or press.

## Accessibility & Inclusion

WCAG 2.1 AA minimum. High contrast body text (≥7:1 on white). Visible focus rings on all interactive elements. Full keyboard navigation for search and catalog. Respect `prefers-reduced-motion`. Color is never the sole indicator of stock status — always paired with text labels.
