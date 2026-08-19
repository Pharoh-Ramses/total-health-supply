# Total Health Supply

Turborepo with three surfaces sharing one Convex backend:

- `apps/web` — THS ecommerce site (Square checkout) plus `/manage` merchandising (retail prices, promotions). Payload still serves the legacy 68k-product catalog during cutover.
- `apps/wms` — warehouse: SKUs, inventory, wholesale clients, fulfillment.
- `packages/backend` — Convex schema and functions (the database).

Each wholesale client runs their own storefront. They take payment themselves and set their own retail. The WMS sells to them at wholesale and ships, white-label when asked.

Marketplace adapters (Amazon, eBay, Walmart) are **not assigned** yet. Channel *policy* (OTC vs provider-only) lives in Convex; no marketplace APIs are called.

## Convex setup (first time)

Schema and functions already live in `packages/backend`. A deployment is the missing piece.

**On your machine (shared cloud project):**

1. Create a Convex account at [dashboard.convex.dev](https://dashboard.convex.dev) if you do not have one.
2. From the repo root:

```bash
npm install
npm run dev:backend
```

The CLI will log you in, create (or select) a project, push the schema, and write `packages/backend/.env.local` with `CONVEX_URL`.

3. Copy that URL into both apps:

```bash
# apps/web/.env.local and apps/wms/.env.local
NEXT_PUBLIC_CONVEX_URL=https://<your-deployment>.convex.cloud
```

4. Restart `npm run dev`, then click **Load demo catalog** on `/manage` or the WMS overview.

Link this local folder to the team project later with `npx convex login` from `packages/backend` if the first run used an anonymous local backend.

**In a cloud agent / CI VM (no login):**

```bash
cd packages/backend
CONVEX_AGENT_MODE=anonymous npx convex dev --once
```

That starts a local backend on `http://127.0.0.1:3210`. Keep `npm run dev:backend` running while you use the apps.

## Develop

```bash
npm install
# in another terminal:
npm run dev:backend
# copy CONVEX_URL from packages/backend/.env.local into
# apps/web/.env.local and apps/wms/.env.local as NEXT_PUBLIC_CONVEX_URL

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
