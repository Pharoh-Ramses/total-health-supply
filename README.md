# Total Health Supply

Turborepo with three surfaces sharing one Convex backend:

- `apps/web` — THS ecommerce site (Square checkout) plus `/manage` merchandising (retail prices, promotions). The public catalog is Convex storefront listings from the WMS.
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
- Merchandising: http://localhost:3000/manage (Clerk staff only)
- WMS: http://localhost:3001 (Clerk staff only)

`/manage` and the WMS are locked to staff. Unsigned visitors hit Clerk sign-in. Signed-in customers who are not on `STAFF_EMAILS` (or `STAFF_CLERK_USER_IDS`, or a Clerk session-token `role` of `staff`/`admin`) see a 403. Convex merchandising and warehouse mutations fail closed the same way — the public Convex URL is not enough. Clerk `publicMetadata.role` is not visible to Convex unless you map it onto the session token (Sessions → Claims), for example `"role": "{{user.public_metadata.role}}"`.

Dashboard setup (once per environment):

1. Clerk: enable the Convex integration (JWT audience `convex`) and add the WMS origin to allowed origins / redirect URLs. If you grant staff via `publicMetadata.role`, add that value to the session token claims so Convex and the Next layouts see the same JWT field.
2. Convex deployment env: `CLERK_JWT_ISSUER_DOMAIN` (Clerk Frontend API URL) and `STAFF_EMAILS`.
3. Vercel storefront: `STAFF_EMAILS`. Vercel WMS: Clerk keys plus `STAFF_EMAILS`.
4. Sync Convex functions with `npx convex dev` in development (use deploy only when shipping the live Convex deployment).

Load the demo warehouse from either `/manage` or the WMS overview after signing in as staff.

Vercel: set the project Root Directory to `apps/web` for the storefront. The WMS is a second Next app (`apps/wms`) and should be a separate project when it is deployed.

## Test

```bash
npm test
```

Architecture notes: `docs/architecture-wms.md`.
