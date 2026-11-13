# M4 candidate B — Vercel microfrontends

Head `ffbdba6` on `feat/marketing-m3`. Design only. No group, SDK install, or cloud change. WMS stays on its own host.

## Current routing

Three Next 16.2.9 apps. Neither public `next.config.ts` sets rewrites, `assetPrefix`, or `cacheComponents`. Marketing `:3002` serves Sanity `/` and `[slug]` (`lib/cms/paths.ts` rejects reserved prefixes), code routes `/contact`, `/request-a-quote`, `/how-ordering-works`, `/studio`, `/api/intake`, `/api/revalidate`, and `/api/draft-mode/*`. Shop `:3000` serves catalog, cart, checkout, account, `/manage`, `/sign-in`, `/sign-up`, `/api/search`, `/api/checkout/square/payment`, `/api/shipstation/webhook`, and `/api/contact`. Shop `proxy.ts` runs Clerk only for `/account`, `/member`, `/checkout`, `/api/checkout`, and `/__clerk`. WMS `:3001` has a separate broad Clerk proxy and `requireWmsAccess`. Shop has route-group layouts, not an `app/layout.tsx`.

`resolvePublicHref` (`lib/links.ts`) emits a hard shop URL, then drops extra query and hash for `/search` and `/products/:slug`. Shop `header-nav.tsx`, `site-footer.tsx`, and `nav-config.ts` still use `next/link` for `/contact`, practice slugs, and `/privacy-policy`. Marketing `AppAnchor` already renders `<a>` for shop hrefs. `marketingRobots` disallows shop prefixes, which matches a standalone marketing origin. Anonymous `/`, `/urgent-care-solutions`, and `/privacy-policy` are 404 because those Sanity documents are unpublished. `/contact` is 200.

## Caller

One authored list, `apps/marketing/lib/routing/shop-paths.ts`. The JSON, `RESERVED_SLUGS`, the link classifier, and robots consume it. A test fails when `microfrontends.json` disagrees. No marketing `rewrites()` and no flag middleware.

```ts
resolvePublicHref("/products/sku?x=1#d", { marketing: proxy, shop: proxy });
// { kind: "shop", href: "http://127.0.0.1:3024/products/sku?x=1#d" }
```

`/search?q=a&page=2#r` keeps `page` and the hash. A shop link whose path is outside the list renders `<a>`.

```json
{
  "applications": {
    "UNBOUND_MARKETING_PROJECT": {
      "packageName": "@ths/marketing",
      "development": { "local": 3002, "fallback": "mfe-fallback.invalid" }
    },
    "UNBOUND_SHOP_PROJECT": {
      "packageName": "@ths/web",
      "assetPrefix": "shop-static",
      "development": { "local": 3000 },
      "routing": [{ "paths": ["see shop-paths.ts", "/shop-static/:path*"] }]
    }
  },
  "options": { "localProxyPort": 3024 }
}
```

Replace `UNBOUND_*` only with real Vercel project names. Package names stay `@ths/marketing` and `@ths/web`. Wrap both configs in `withMicrofrontends` without dropping shop redirects or either `images.remotePatterns`. Marketing is the default app: it has no `routing` field. A child catch-all would overlap shop paths, and the schema rejects overlaps.

## Precedence

A child pattern wins. Every other path is marketing. Shop patterns, each as `/prefix/:path*` (zero or more segments): `/products`, `/categories`, `/search`, `/cart`, `/checkout`, `/account`, `/member`, `/sign-in`, `/sign-up`, `/manage`, `/shop`, `/api/search`, `/api/checkout`, `/api/shipstation`, `/api/contact`, `/__clerk`, and `/shop-static`. Marketing keeps `/`, code pages, `[slug]`, `/studio`, `/api/intake`, `/api/revalidate`, `/api/draft-mode`, `/llms.txt`, `/robots.txt`, and `/sitemap.xml`. Add `shop` and `member` to `RESERVED_SLUGS`. `shop` is missing today, so `[slug]` would answer `/shop` and the shop redirect to `/products` would never run. `/member` is Clerk-matched and has no page.

## Assets

Marketing keeps unprefixed `/_next/static` and `public/`. Shop JS and CSS use asset prefix `shop-static`. Installed `assetPrefix` docs cover `_next/static` and leave `public/` and the optimizer alone. `image-config.js` defaults `images.path` to `/_next/image`; the image guide allows a prefix. Set shop `images.path` to `/shop-static/_next/image`. Move shop-referenced `public/` files under `public/shop-static/` and point those URLs there. If the wrapper prefixes `images.path` again, remove the manual value. Both apps ship `opengraph-image` and `site.webmanifest`; on the composite those root URLs are marketing's. Shop HTML that still needs an icon must point at `/shop-static/...`.

## Auth, cookies, actions

Leave `apps/web/proxy.ts` and `apps/wms/proxy.ts` as they are. Next 16's file is `proxy.ts`; `runMicrofrontendsMiddleware` would be a second router, so M4 uses static paths. `ths-cart` stays httpOnly, `path=/`, `sameSite=lax`, and host-only (`lib/cart/store.ts` sets no `domain`). Draft cookies stay on marketing with `path=/`. Shop `experimental.serverActions.allowedOrigins` lists the composite host alone. Installed `serverActions.md` still nests that key under `experimental`. Cart and subscription actions POST to the shop page, so the path table carries them. WMS is absent from the group. It shares the Clerk application on another host, so its session stays out of the public cookie jar.

## SEO and standalone origins

On the composite host, marketing robots allow `/products` and `/categories`, and the marketing sitemap lists `/products/sitemap/{id}.xml` on that host. A standalone marketing origin keeps today's disallow list and lists no product shards. A standalone shop origin is noindex and is not a second canonical. `/studio` and `/api/draft-mode` stay disallowed. Unpublished home, practice, and policy URLs stay 404 until a business publish. Fixture `/m2-draft-isolation-check` can prove the marketing owner earlier.

## Local proof versus native rewrites

Native rewrites can be curled across two local `next start` processes with no new package, fallback host, or project name. This candidate needs an authorized `@vercel/microfrontends` install before any proxy run. Then start shop `:3000` and marketing `:3002`, and run `microfrontends proxy` on `:3024` with both app names in `--local-apps` and `MFE_DEBUG=1`. Root `turbo dev` also starts WMS, so it is the wrong process. Request the proxy port. A direct child port redirects to the proxy unless `MFE_DISABLE_LOCAL_PROXY_REWRITE=1`.

Pass when the fixture is marketing 200; `/` is marketing's unpublished 404 rather than the shop catalog; `/products` and `/search` keep their extra query on shop; `/api/intake` and `/api/draft-mode/enable` are marketing; `/api/search`, `/api/shipstation/webhook`, `/api/contact`, `/__clerk`, and `/shop` are shop; `/_next/static` is marketing and `/shop-static/_next/` is shop; product HTML requests `/shop-static/_next/image`; the debug log never contacts `mfe-fallback.invalid`. The schema requires `development.fallback`. If the proxy rejects `.invalid` or dials it, this candidate has no cloud-free proof and native rewrites are the smaller spike. `validateRouting` does not prove HTTP, cookies, or actions. Browser, performance, and signed-in Clerk stay open. Repo Turbo `^2.5.8` meets the documented 2.4.2 proxy floor and does not remove the install or fallback gate.

## Rollback and deletion

Stopping the proxy leaves the two dev servers independent. Keep shop marketing routes in the same change that adds the path table, so a reverted JSON still has those pages on the shop origin. A later production rollback is an operation on the default-app deployment. This design does not perform it.

Remove shop `/`, shop `[slug]` practice and legal pages, shop `/contact`, and shop marketing nav only after the proxy proof, plus anonymous composite 200s from marketing for published home, each live practice slug, and legal pages. A fixture 200 does not satisfy that. Product HTML must show `shop-static`, and `ths-cart` must still omit `Domain`. Unit tests do not open this gate. Until then, shop `[slug]` remains a second editorial copy on the shop origin. `/api/contact` stays shop-owned until a composite intake POST is proven. Marketing forms keep `/api/intake`.

## Unresolved

Project names, the microfrontends group, and a preview domain are unset, so production routing has no target. The skill's middleware helper is unverified against this repo's `proxy.ts`. Whether `withMicrofrontends` rewrites `/_next/image` or metadata routes is unverified. Whether the local proxy dials `development.fallback` during startup is unverified. Signed-in Clerk, Server Action acceptance, a synthetic ShipStation delivery, browser lanes, and performance remain open. Business 404s block cutover. The M3 loopback does not verify this contract.
