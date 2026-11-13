# M4 design judgment

Independent scores before reading `m4-root-assessment.md`. Contracts only. Head stays `ffbdba6`. No implementation.

| Outcome | A native (Sol) | B microfrontends |
| --- | --- | --- |
| Explicit routes, query, deep links | 2 | 2 |
| Cloud-free local proof | 2 | 1 |
| Assets, optimizer, public, metadata | 2 | 1 |
| Cart, actions, Clerk, hard links | 2 | 1 |
| Robots and sitemap discovery | 2 | 1 |
| One route authority | 2 | 1 |
| Rollback before replacement 200 | 2 | 2 |
| Total | 14 | 9 |

Root scored A 14 and B 11. Same base. Disagree on B only: actions 1, not 2, and route authority 1, not 2. B states `allowedOrigins` and page-path POSTs, but not how its proxy preserves the browser host. Its JSON path list is a second copy, and `withMicrofrontends` is a second router. Fallback remains an untested dependency, not a proven dial failure, so proof stays 1 rather than 0.

## Base and grafts

Base is A: marketing is the public origin, shop is the upstream, WMS stays on its own host, commerce authority stays put. Two grafts:

1. One shop prefix, `/shop-static`. Set `images.path` to `/shop-static/_next/image`. `assetPrefix` must start with `/`. Installed `load-custom-routes.js` already adds beforeFiles `${assetPrefix}/_next/:path+` → `/_next/:path+`, and `base-server.js` runs `handleNextImageRequest` after that rewrite. The handler still matches only `/_next/image`. A separate `/shop-image` alias is the fallback if this request misses, not the starting shape. `assetPrefix` does not move `public/` or metadata routes.
2. One topology switch for robots. Composite allows `/products` and `/categories` and advertises a sitemap index plus existing product shards. Standalone marketing keeps today's disallow and lists no shards. Do not put sitemap XML in a urlset. Reject A's host-matched `X-Robots-Tag`: `proxy-request.js` sets `changeOrigin` and copies Host to `x-forwarded-host`, so a noindex on the internal host can ride the rewrite. Cache isolation is unproven.

Reject the SDK, project names, fallback host, `/api/public-navigation`, and any origin-adapter framework. `/shop` and `/shop/` stay marketing redirects to `/products` so Location cannot be built from the internal host. Reserve `shop`, `member`, `__clerk`, and `shop-static` against CMS slugs. `classifyPath` must keep every query key. Fragments stay in the caller.

## First proof and stop

First proof is two loopback `next start` processes only: marketing `:3002` as the public origin, shop `:3000` as upstream, anonymous fixture, no cloud write. Pass when `/` is marketing's unpublished 404; `/products` and `/search?q=a&page=2` stay shop and keep the extra query; `/shop?x=1` redirects to the public `/products?x=1`; `/api/intake` is marketing and `/api/search`, `/api/contact`, and `/__clerk` are shop; `/_next/static` is marketing and `/shop-static/_next/image` is the shop optimizer; a rendered cart action POST through the public origin persists host-only `ths-cart` with no `Domain`, survives a marketing GET, and rejects a foreign Origin.

Stop if `/` reaches the shop catalog, the optimizer request is not shop image bytes, the redirect or action leaks the upstream host, or `Set-Cookie` gains `Domain`. Do not continue into public-file moves, SEO cleanup, shop editorial deletion, business publication, deploy, or domain changes. Signed-in Clerk, browser, performance, and live Sanity gates stay open. Business `/`, practice, and privacy 404s are expected and block cutover only. No Studio login.

## Unresolved

Production-mode image rewrite, redirect Location, and action CSRF are source-backed and unexecuted. `action-handler.js` prefers `x-forwarded-host` over `host`, which is why a matching public Origin should pass. Emitted shop metadata may still point at marketing's root icon, manifest, or OG route. Rewrite cache keying is unknown. The SDK wrapper is unused on this base.
