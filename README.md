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

## Vercel

Two projects (team `rume-health`):

| Project | Root Directory | URL |
| --- | --- | --- |
| `total-health-supply` | `apps/web` | https://total-health-supply.vercel.app |
| `total-health-supply-wms` | `apps/wms` | https://total-health-supply-wms.vercel.app |

`apps/web/vercel.json` installs from the monorepo root with `bun install --os linux --cpu x64` so `@ths/backend` resolves and sharp’s linux-x64 + libvips binaries are present for Vercel’s Node runtime.

`apps/web/next.config.ts` also sets `outputFileTracingIncludes` for `@img/sharp-libvips-linux-x64` (and related packages) so Next’s file tracer packs `libvips-cpp.so` into serverless functions. Without that, Payload’s `sharp` import fails at runtime with `ERR_DLOPEN_FAILED`.

### Required env (Vercel → Environment Variables → all targets) for `total-health-supply`

Copy from `apps/web/.env.example`. At minimum:

- `DATABASE_URL` — Neon **pooled** connection string (`…-pooler…`, `sslmode=require`)
- `PAYLOAD_SECRET`
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY`
- `NEXT_PUBLIC_SITE_URL` — public origin (no trailing slash), e.g. `https://total-health-supply.vercel.app`

Optional but recommended: `NEXT_PUBLIC_CONVEX_URL`, Square, ShipStation, SendGrid, S3/Tigris.

After changing env vars, redeploy. Check `GET /api/health` — it returns which required keys are missing without exposing secrets.

A site-wide HTML 500 with `x-matched-path: /500` is usually a serverless boot failure: missing `DATABASE_URL` / Payload connectivity, or (on sharp 0.35+) missing traced `libvips` native binaries — check Vercel runtime logs for `Could not load the "sharp" module`.

## Test

```bash
npm test
```

Architecture notes: `docs/architecture-wms.md`.
