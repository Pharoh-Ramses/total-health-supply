# Total Health Supply

Turborepo with four surfaces sharing one Convex backend:

- `apps/web` — THS shop (Square checkout) plus `/manage` merchandising (retail prices, promotions). The public catalog is Convex storefront listings from the WMS.
- `apps/marketing` — public marketing pages. Practice pages, contact, and policies. Supply links open the shop.
- `apps/wms` — warehouse: SKUs, inventory, wholesale clients, fulfillment.
- `packages/backend` — Convex schema and functions (the database).

Each wholesale client runs their own storefront. They take payment themselves and set their own retail. The WMS sells to them at wholesale and ships, white-label when asked.

Marketplace adapters (Amazon, eBay, Walmart) are **not assigned** yet. Channel *policy* (OTC vs provider-only) lives in Convex; no marketplace APIs are called.

## Develop

```bash
npm install
# in another terminal:
npm run dev:backend
# copy the deployment URL into apps/web/.env.local and apps/wms/.env.local
# as NEXT_PUBLIC_CONVEX_URL

npm run dev
```

- THS shop: http://localhost:3000
- Merchandising: http://localhost:3000/manage
- WMS: http://localhost:3001
- Marketing: http://localhost:3002 (`npm run dev:marketing`)

Load the demo warehouse from `/manage`. The WMS at port 3001 is the warehouse portal.

Vercel: set the project Root Directory to `apps/web` for the shop. The WMS is a separate Next app (`apps/wms`). Marketing (`apps/marketing`) is a separate Next app and is not the production storefront.

## Test

```bash
npm test
```

Architecture notes: `docs/architecture-wms.md`.
