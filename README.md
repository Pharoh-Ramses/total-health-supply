# Total Health Supply

Turborepo with three surfaces sharing one Convex backend:

- `apps/web` — THS ecommerce site (Square checkout) plus `/manage` merchandising (retail prices, promotions). Payload still serves the legacy 68k-product catalog during cutover.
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

- THS site: http://localhost:3000
- Merchandising: http://localhost:3000/manage
- WMS: http://localhost:3001
- Payload CMS (legacy catalog): http://localhost:3000/admin

Load the demo warehouse from either `/manage` or the WMS overview.

Vercel: set the project Root Directory to `apps/web` for the storefront. The WMS is a second Next app (`apps/wms`) and should be a separate project when it is deployed.

## Test

```bash
npm test
```

Architecture notes: `docs/architecture-wms.md`.
