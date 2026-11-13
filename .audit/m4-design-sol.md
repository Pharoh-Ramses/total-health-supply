# Candidate A: marketing front door with ordinary Next rewrites

Design only, grounded at `ffbdba68d180f4633f085718310ae30f61a7fd2b` on `feat/marketing-m3`. No implementation or new verification was performed.
Read first: `.audit/m4-grounding.md`; architect runner/rationale/red-flag instructions; persistent pstack routing. This runner starts no children.

## Caller contract

Let P be the browser-facing origin and S the shop's internal upstream origin. Marketing serves P; shop keeps its URLs; WMS stays separate. Convex/WMS retains commerce authority; Sanity owns editorial content.
Example local topology: P=`http://localhost:3002`, S=`http://localhost:3000`. These are fixture settings, never deployment defaults.
Both apps use `NEXT_PUBLIC_SITE_URL=P`; marketing also uses `NEXT_PUBLIC_MARKETING_URL=P` and `NEXT_PUBLIC_SHOP_URL=P`. Only marketing receives server-only `SHOP_UPSTREAM_ORIGIN=S`. Proposed `SITE_INDEXING` defaults to `private`; `canonical` requires approved public cutover.
Validate explicit origins at config load: no credentials, query, fragment, or pathname; HTTPS outside loopback; S must differ from P and must never resolve back through P.
Keep one Next-compatible ownership manifest in proposed `routing/public-site.ts`; derive rewrites, link classification, CMS reservations, and proof cases from it. No new package or SDK.
The existing branded `Origin` and its parser in `apps/marketing/lib/origins.ts` should move to that neutral module rather than gain another definition.
```ts
// Proposed marketing next.config.ts fragment, retaining current images/transpile settings.
const S = parseUpstreamOrigin(process.env.SHOP_UPSTREAM_ORIGIN);
async function rewrites() {
  return { beforeFiles: [
    ...shopPaths.map(source => ({ source, destination: `${S}${source}` })),
    { source: '/shop-image/_next/image', destination: `${S}/_next/image` },
  ], afterFiles: [], fallback: [] };
}
// Proposed shop config additions; retain its image allowlists and Clerk proxy.
// assetPrefix: '/shop-static', images.path: '/shop-image/_next/image'
// beforeFiles alias '/shop-image/_next/image' -> '/_next/image' for direct-origin use.
// Boundary signature: parseUpstreamOrigin(raw: unknown): Origin, body not implemented.
```
Real callers stay simple: `<a href="/products/widget?campaign=m4#details">`, `<a href="/contact">` from shop, and `fetch('/api/search?q=gloves&limit=8')` inside shop.

## Ownership and precedence

Installed `rewrites.md` orders headers, redirects, Proxy, beforeFiles, static files/pages, afterFiles, dynamic routes, fallback. Use beforeFiles with disjoint external destinations.
`shopPaths` is exactly the same-path shop rows below, with `/:path*` for prefixes. The image alias is the only upstream path translation.
| Incoming path | Owner and handling |
| --- | --- |
| `/shop`, `/shop/` | Marketing issues the existing permanent `/products` redirect; preserve query and default slash normalization. |
| `/products`, `/categories`, `/search`, `/cart`, `/checkout`, `/account`, `/sign-in`, `/sign-up`, `/manage` and descendants | Shop, including `/products/sitemap/[id].xml`, checkout success, and auth catch-alls. |
| `/member` and descendants, `/__clerk` and descendants | Shop even where the baseline returns 404; preserve existing middleware ownership. |
| `/api/search`, `/api/contact`, `/api/shipstation/webhook` | Exact shop handlers; `/api/contact` deliberately remains the legacy handler, never silently becomes intake. |
| `/api/checkout` and descendants | Shop, including `/api/checkout/square/payment`; preserve methods, bodies, auth headers, callback paths, and query secrets. |
| `/shop-static`, `/shop-public`, `/shop-seo` and descendants | Shop namespaces; no marketing filesystem or editorial match may take them. |
| `/shop-image/_next/image` | Marketing forwards to S`/_next/image`, preserving the complete query. |
| `/studio/**`, `/api/draft-mode/**`, `/api/revalidate`, `/api/intake`, proposed `/api/public-navigation` | Marketing; all other `/api` paths stay marketing-owned and unknown endpoints return 404. |
| `/`, `/contact`, `/request-a-quote`, `/how-ordering-works`, editorial single slugs, root metadata/discovery and remaining paths | Marketing, including genuine missing-page responses; no shop fallback on CMS 404 or outage. |
Reserve `/shop`, `/member`, `/__clerk`, and every new namespace against CMS slugs as well as current `lib/cms/paths.ts` reservations. Check actual route inventory against the manifest.
Plain config suffices when this partition is static, both origins are directly reachable, and the deployment adapter preserves the HTTP contract. No request-time router or SDK is needed.
If tenant/user/feature-dependent routing becomes required, or the adapter fails the contract, revise this candidate before scaling; config cannot repair missing forwarding semantics.

## Assets and navigation

Marketing retains `/_next/static/**` and `/_next/image`. Shop uses `/shop-static/_next/static/**` for chunks, CSS, and imported fonts/media; forward that namespace unchanged.
Installed `multi-zones.md` says Next 15+ serves assetPrefix assets without the older child asset rewrite. It does not promise image optimization or prefix public files.
Installed `image.md#path` controls generated optimizer URLs; `server/next-server.js#handleNextImageRequest` still recognizes `/_next/image`. Hence the explicit image alias, to be proven in production-mode servers.
Move shop public files to `apps/web/public/shop-public/`; update references. Shop-owned icon/OG handlers and manifest URLs also move under `/shop-public`, with explicit shop layout metadata.
Inspect emitted metadata to remove root file-convention overrides; update manifest icon URLs and choose `/products` as its shop start URL/id. Marketing owns root icons, manifest, and OG.
Fetch both optimizer URLs with local PNG, static-import media, and permitted remote product/Sanity images; assert MIME, decoded dimensions, and distinct content. Test local `url=/shop-public/...` resolution inside the shop optimizer.
Use hard anchors across zones in both directions. Shop `site-logo.tsx`, `header-nav.tsx`, `site-footer.tsx`, breadcrumbs, and editorial CTAs currently contain Next Links; migrate cross-zone callers together.
Fix marketing `lib/links.ts#classifyPath`: retain pathname, every query key/value, repeated keys, and fragment instead of reconstructing product/search URLs. Fragments are a caller/browser concern, never an HTTP rewrite input.

## Identity, cookies, and actions

Keep `apps/web/proxy.ts` Clerk protection for account/member/checkout/api-checkout plus `/__clerk`; do not add a second Clerk boundary to marketing. Keep shop route-group root layouts intact.
Shop Server Actions POST to their current page paths, not an `/api/actions` prefix. Forward RSC/action headers and streamed responses unchanged, including redirects and each Set-Cookie header.
Set `experimental.serverActions.allowedOrigins` to exact P.host values, including the port locally, on each app that handles actions. Never wildcard preview domains or disable origin validation.
`lib/cart/store.ts` writes host-only `ths-cart`, httpOnly, SameSite=Lax, Path=/, with no Domain. Preserve those attributes; P owns the browser cookie. Do not migrate cookies to S.
Marketing owns intake Origin validation, so `INTAKE_ALLOWED_ORIGINS` must contain exact P.origin. Existing M3 loopback values are not configuration for public routing.
Sanity's Path=/ preview cookies can reach shop; retain capability checks and prove neither zone enables drafts from the other's cookie. Clerk and cart cookies must survive marketing navigation unchanged.
Installed `proxy-request.js` uses changeOrigin=true and sets x-forwarded-host from the incoming Host. Prove actual host/protocol handling and Clerk redirects through P; local source is not hosted-adapter evidence.

## SEO and standalone origins

Both zones emit canonical/OG/JSON-LD URLs on P, never S. Marketing owns `/robots.txt`, `/sitemap.xml` and `/llms.txt`; public products/categories must remain crawlable.
Marketing sitemap retains only published editorial plus code pages. Add shop `/shop-seo/sitemap.xml` for catalog indexes/categories and `/shop-seo/sitemap-index.xml` listing that file and the existing product shards.
Marketing robots advertises its sitemap and the shop sitemap index. Shop keeps product-count/shard calculation from `lib/seo/sitemap-data.ts`; remove its marketing/legal/practice entries when ownership transfers.
Exclude Studio, preview/API, manage, member/account, cart/checkout, and sign-in/up from indexing; use noindex on private pages as well as robots exclusions. Keep shop-static/public/image/seo assets crawlable for rendering and discovery.
Local/preview builds default to noindex. Direct noncanonical deployment origins also need noindex and must not advertise themselves; canonical URLs alone do not satisfy this requirement.
Candidate config policy uses headers() host/header matching: add X-Robots-Tag=noindex when neither Host nor the exact approved forwarded public host identifies P. Forwarded host is SEO context, never an auth credential.
Do not blanket-noindex S: those headers can propagate through rewrites to public catalog pages. Alternate direct/P requests to prove cache/header isolation; hosted cache and trusted forwarding remain an external gate.
If the adapter cannot isolate this policy safely, require approved upstream access protection or revise the response policy before indexable cutover. Do not provision protection during design.

## Local controlled proof and stopping rules

Future first deliverable is proposed `scripts/verify-m4-routing.ts`, a process owner running exact-head production builds and two loopback servers, with fixture identity and redacted HTTP receipts under `docs/marketing-evidence/M4/`.
It must scrub payment/mail/cloud-write credentials, use the anonymous local Convex fixture, preserve user env files, refuse occupied ports, and clean up only its children. Do not run it in this design task.
Proposed commands after implementation: `/tmp/bun-1.3.14/bin/bun run --filter=@ths/web build`; the corresponding marketing build; then `/tmp/bun-1.3.14/bin/bun scripts/verify-m4-routing.ts`.
Run existing `verify-published-fixture.ts` against P only if labeled `/m2-editor-preview` is already published; absent fixture means no proof. A later explicit fixture-only lifecycle may publish/unpublish that synthetic ID with revision checks, never business documents.
Without an existing fixture, use an isolated loopback Sanity HTTP-response fixture for the real Next renderer, scoped to the proof process. Record that it proves routing/SSR, not real Sanity publication; retain the live-Sanity gate.
Require ownership/body assertions for every table row, unknown route 404, encoded deep links/repeated queries, slash redirects, both asset trees/optimizers, canonical and sitemap contents, and anonymous draft rejection.
Drive an actual rendered cart action using its emitted action ID and a cookie jar: add a synthetic SKU, GET a marketing page, change quantity, and assert persisted ths-cart plus allowed/foreign-Origin behavior. A hand-set cookie alone is insufficient.
Probe integration rejection paths without real effects; valid synthetic webhook/callback handling needs isolated test transports. Anonymous Clerk redirects do not prove signed-in sessions. No payment or customer mail is part of proof.
Current `route-smoke.ts` accepts home 404 and requires Disallow:/products, so it cannot be the composite oracle. Business `/`, `/urgent-care-solutions`, and `/privacy-policy` still anonymously 404 and block cutover.
Delete shop `/`, `/contact`, `[slug]`, editorial loaders/components, and copied editorial authority only after every replacement URL has approved published content, anonymous 200/canonical/asset receipts through P, and complete composite browser/auth/action/SEO/rollback evidence at the exact head.
Before deletion, migrate shop nav away from `getPracticeSolutionNav`, static practice fallback/footer data, and editorial sitemap imports. Proposed marketing `/api/public-navigation` returns published labels/paths; shop consumes that projection with only code-owned commerce/contact fallback links. Prove no surviving imports need removed loaders. Unit tests alone never authorize deletion.
Rollback retains the immutable pre-M4 shop deployment plus its configuration as the previous front door; rehearse switching a local gateway back to that artifact, preserving P, cookies, auth callbacks, orders, and inventory. Do not rollback to the stripped shop build.
No automatic CMS-404 fallback or dual editorial writes. A later approved rollback changes routing only; it never reverses Convex data or silently unpublishes content.
Open external gates: approved business publication/references, standalone marketing project and preview topology/protection, real Clerk signed-in continuity and WMS staff recovery, editor/media browser review, screenshots/video, matched performance, synthetic integration validation, hosted rollback, and clean exact-head independent review.
Synthesis is pending comparison with Candidate B. A accepts hard cross-zone navigation and explicit namespaces in exchange for no platform routing dependency; its first spike must disprove the image/forwarding/cache assumptions before broad implementation.
