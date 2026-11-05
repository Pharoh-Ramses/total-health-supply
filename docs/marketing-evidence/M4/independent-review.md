# M4 independent review

Reviewer pass on `t3/m4-native-routing-foundation` starting at `d52f8ebb5dc13759be4d5acc64d960abcfaa2534`. Application behavior was not edited. Browser interaction was not run.

## Verdict

The native composite router matches the M4 contract for this unit, and the CLI product-to-cart proof now passes against a probe-owned mocked catalog. This is not a public cutover and not live Convex inventory. Two application gaps stay open for root. No application file was changed in this pass.

## Routing source

Checked `packages/site-routing/src/public-site.ts`, both `next.config.ts` files, `apps/marketing/lib/links.ts`, `apps/marketing/lib/cms/paths.ts`, and `apps/web/components/zone-link.tsx` against `m4-implementation-contract.md` and Next `16.2.9` in this install.

- Composite mode fails closed. Empty or `standalone` stays standalone. Invalid origins, credentials, non-HTTPS public hosts, and equal public/upstream origins throw.
- Marketing `beforeFiles` rewrites only the manifest paths. There is no `/api/:path+` rewrite. `/api/not-a-shop-route` returned marketing 404.
- Installed `node_modules/next/dist/lib/load-custom-routes.js` prepends `${assetPrefix}/_next/:path+` to `beforeFiles`. Shop `assetPrefix` is `/shop-static`. One image namespace is enough: public and upstream `/shop-static/_next/image?url=%2Ffavicon-32x32.png&w=32&q=75` both returned the same 32x32 PNG.
- Installed `proxy-request.js` sets `x-forwarded-host` from the incoming Host and uses `changeOrigin`. `action-handler.js` prefers `x-forwarded-host` and compares it with `Origin`. Shop `allowedOrigins` is only the public host. Foreign `Origin: https://invalid.test` returned 500, the shop log contained `Invalid Server Actions request` and `invalid.test`, and the response set no replacement `ths-cart` cookie.
- `resolvePublicHref` keeps `url.search` and `url.hash`. `verify-public-boundaries.ts` still expects `/search?q=a&page=2&q=b#r` to survive. The old search-only reconstruction is gone.
- `saveCart` sets `httpOnly`, `path`, `sameSite`, and `maxAge`. The add response attributes were `path`, `expires`, `max-age`, `httponly`, `samesite`, with no `domain`.
- `/shop?x=1` redirected to public `/products?x=1` with no upstream host in `Location`.
- Reserved CMS slugs include `shop`, `member`, `__clerk`, and `shop-static`. Header, footer, logo, and breadcrumbs use `ZoneLink`.

`packages/site-routing` checks, marketing public-boundary checks, and marketing `tsc --noEmit` passed. Shop application source did not change in this pass, so shop unit tests and ESLint were not re-run.

## Catalog proof

`verify-m4-routing.ts` owns a loopback HTTP fixture on `127.0.0.1`. It answers Convex `POST /api/query` for an allowlist of storefront, promotion, and category reads. Mutations, actions, and unknown calls are rejected. Nothing is proxied to a cloud deployment. The row is the labeled synthetic product `m4-local-synthetic` / `M4-LOCAL-1`. `wholesalePrice` 77.77 is on the fixture row and was absent from the rendered HTML.

The shop production build was given that fixture URL as `NEXT_PUBLIC_CONVEX_URL`. Marketing was left with an empty catalog URL. Starting head recorded in the receipt is `d52f8ebb5dc13759be4d5acc64d960abcfaa2534`.

The public origin rendered `/products/m4-local-synthetic` with the title, SKU, `$9.50`, `$12.50`, `In stock`, and `Add to cart`. The add-action id `4042dcd995d719afe7198c3cc691b2634e3039f4c4` from `addToCartAction` in the server-reference manifest was present in the client chunk the product page served: `/shop-static/_next/static/chunks/0zx01u-9d64v6.js`. Posting that action through the public origin set a host-only cart cookie. The cart rendered the synthetic title, and the update action changed the quantity to 4.

A startup self-test rejects `/api/mutation`, `/api/action`, and `storefronts:upsertListing` before request counters reset. The served run then recorded 17 allowlisted reads, 0 unknown reads, and 0 writes. Those zeroes mean the apps did not send writes during build and browse. They do not mean writes are forwarded.

## Root claims

- Request-specific CSRF rejection is in the probe and passed on this run.
- The catch path still writes `passed: false` for a thrown failure. This pass did not repeat the missing-Next fault injection, because that would replace the passing receipt.
- At `d52f8eb` the add action was not tied to a rendered product. That CLI gap is closed here only for the mocked fixture.

## Comment and suppression review

No `eslint-disable`, `@ts-expect-error`, `@ts-ignore`, or `as any` was added in the application diff. `apps/web/next.config.ts` has a two-line comment that Next rewrites `/shop-static/_next/:path+` internally and that a second image namespace is unnecessary. That matches `load-custom-routes.js`. It is a narrative comment, not a suppression, and it was left in place. The probe comment about posting the add action to the product route records that an internal Next forward drops `Set-Cookie`. It is not application code.

## Decision trail

`.audit/marketing-migration.tsv` row 42 (`2026-11-05T23:32:11Z`) says the rendered product journey and independent review were still next, after a passing loopback at `d52f8eb`. That was accurate then. It does not prove a live catalog journey. Do not cite it as the current product-to-cart result.

## Defects for root

1. Shop pages still client-navigate to marketing `/contact` with `next/link`. Confirmed at `apps/web/components/product-detail-experience.tsx` (Request quote), `apps/web/app/(site)/categories/page.tsx` (Contact us), and `apps/web/app/(site)/account/memberships/page.tsx` (Contact support). Header, footer, logo, and breadcrumbs use `ZoneLink`. This CLI pass did not click the links. In composite mode those `next/link` hops can ask the shop router for a marketing page.
2. Composite shop hrefs still come from `NEXT_PUBLIC_SHOP_URL` in `apps/marketing/lib/origins.ts`, default `http://localhost:3000`. That value is not forced to the validated public origin. The loopback sets `NEXT_PUBLIC_SHOP_URL` to the public origin, so this run did not emit an upstream href. A composite process that leaves the default in place would.

## Open gates

- Browser interaction
- Signed-in Clerk and WMS. Account and payment returned 500. That is not authenticated functionality.
- Live Convex persistence and warehouse inventory. This fixture is mocked.
- Performance
- Hosted cache and standalone rollback rehearsal
- Composite robots and sitemap
- Public-file moves and root metadata ownership
- Remote image optimizer
- Shop `metadataBase` fallback to `http://localhost:3000`
- Draft business pages still 404 and block cutover

Homepage 404 stayed marketing. No business page was published. No cloud backend, domain, or deployment was written by this probe.
