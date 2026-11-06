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

## Public route ownership

`apps/web` renders commerce and merchandising. Its standalone root opens the catalog search. Its logo, practice menus, contact, quote, ordering, and policy links open marketing. Known legacy editorial paths redirect to marketing. Unknown editorial slugs return 404 in the shop.

`apps/marketing` renders the home, practice, and policy pages from existing content when no matching Sanity document is published. A published document overrides that fallback. CMS `noIndex` also overrides fallback discovery. Navigation, sitemap, and `llms.txt` include the available fallback pages. Catalog and ordering CTAs open the shop. No content publication is required for these fallback pages.

In standalone development, the default origins are `http://localhost:3000` for the shop and `http://localhost:3002` for marketing. Set `NEXT_PUBLIC_SHOP_URL` and `NEXT_PUBLIC_MARKETING_URL` on both apps for public builds. `NEXT_PUBLIC_SITE_URL` can supply the current app's origin when its named variable is unset. Public configurations with a missing counterpart origin fail at config load. Production builds require both origins, including explicit loopback values for local verification. Values must be HTTP loopback or HTTPS origins without paths, credentials, queries, fragments, or trailing slashes. Standalone origins must differ.

Composite hosting sets `THS_SITE_TOPOLOGY=composite`, `NEXT_PUBLIC_SITE_URL` to the shared public origin, and `SHOP_UPSTREAM_ORIGIN` to the separate shop server on both apps. `NEXT_PUBLIC_SITE_URL` takes precedence over standalone link origins in this mode. Marketing owns `/` and editorial paths and proxies the commerce paths defined in `packages/site-routing`. The shop's direct editorial requests redirect to the public origin. Rebuild both apps when changing origins or topology because Next.js compiles public values into browser bundles.

The [deployment discovery](docs/marketing-deployment-discovery.md) does not establish a production marketing origin. Choose and configure hosted origins before deployment.

## Test

```bash
npm test
```

Architecture notes: `docs/architecture-wms.md`.
