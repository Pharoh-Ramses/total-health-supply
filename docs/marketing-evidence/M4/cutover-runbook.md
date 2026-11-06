# M4 cutover and rollback runbook

This is source configuration and a local loopback rehearsal. No domain change, Sanity publication, Vercel project, or deployment is part of this unit. Composite routing is not the public front door.

The loopback result lives in `loopback.md` and `loopback.json` in this directory. Those files are the proof. This runbook is the procedure and the gates that procedure does not close.

## Topology

`THS_SITE_TOPOLOGY` empty or `standalone` is the default. Each app keeps its own origin, its own robots file, and its own root assets.

`composite` is the shared public origin. Marketing owns the public host. Shop pages, shop APIs, and `/shop-static` are rewritten to `SHOP_UPSTREAM_ORIGIN`. The upstream origin must be a different origin from `NEXT_PUBLIC_SITE_URL`. Origins have no path, query, fragment, or credentials. Non-loopback origins are HTTPS.

`/shop` and `/shop/` redirect to `/products` on the public host. There is no blanket `/api/:path+` rewrite.

## Environment ownership

Values that Next compiles into `process.env.NAME` reads are fixed at `next build`. A later process restart does not replace them. Dynamic reads of the whole `process.env` object see the runtime environment.

| Name | Where it belongs | When it takes effect |
| --- | --- | --- |
| `THS_SITE_TOPOLOGY` | Marketing and shop servers. Server-only. | Build, because `next.config.ts` reads it while compiling rewrites, `assetPrefix`, and `allowedOrigins`. Runtime too, because robots and sitemap code read the env object. |
| `NEXT_PUBLIC_THS_SITE_TOPOLOGY` | Both apps. `next.config.ts` sets it from the validated topology. | Build for client asset paths (`shopAssetUrl`). Runtime for any dynamic env-object read. |
| `THS_SITE_INDEXING` | Both apps. Unset or `private` is the fail-closed default. `public` is explicit. | Keep build and runtime values identical. Metadata and robots may be prerendered or cached. Rebuild and redeploy both apps to change policy; do not rely on a runtime toggle. Local and preview stay `private`. |
| `NEXT_PUBLIC_SITE_URL` | Shop canonical, Open Graph, manifest, JSON-LD, and sitemap URLs. Marketing uses it only when `NEXT_PUBLIC_MARKETING_URL` is unset. | Build. Composite shop config sets it to the validated public origin. Standalone shop config does not override the process value. |
| `NEXT_PUBLIC_MARKETING_URL` | Marketing metadata and editorial URLs. | Build. Composite marketing config replaces a stale shell value with the validated public origin. |
| `NEXT_PUBLIC_SHOP_URL` | Marketing links to the shop. | Build. Composite marketing config replaces it with the same public origin. Standalone keeps the real shop origin. |
| `SHOP_UPSTREAM_ORIGIN` | Both server configs require it to validate composite topology. Only marketing uses it as a rewrite destination. Never expose it to browser code. | Build. It is not a public URL and must differ from the public origin. |
| Clerk, Convex, Square, SendGrid, ShipStation | Shop, and the Convex deployment for order push. Marketing has no Clerk and no cart. | Shop runtime, except `NEXT_PUBLIC_*` keys, which are compiled. Do not copy legacy Payload, database, WooCommerce, or storage entries into marketing. |
| `SANITY_API_READ_TOKEN`, `SANITY_REVALIDATE_SECRET` | Marketing server only. | Runtime. Published reads do not need the token. |
| `INTAKE_SITE_URL`, `INTAKE_BEARER`, `INTAKE_ALLOWED_ORIGINS` | Marketing server. The site URL targets the separately approved intake backend, not the public catalog deployment. The bearer must also be configured on that backend and on the WMS recovery server. | Runtime. Allowed origins must include the exact composite public origin. Missing configuration returns unavailable instead of claiming a request was saved. |
| `INTAKE_TRUST_PROXY`, `INTAKE_TRUSTED_IP_HEADER` | Marketing server, only after the hosting infrastructure's trusted network-header behavior is verified. | Runtime. Do not enable trust for arbitrary client-supplied forwarding headers. `INTAKE_LOCAL_NETWORK_ID` is for an explicit local fixture, not a production substitute. |

`apps/web` project `total-health-supply` keeps commerce env. `apps/wms` project `total-health-supply-wms` stays the warehouse app and receives private intake recovery settings. Marketing, once a project exists, gets editorial, topology, and server-only intake settings. Notification provider credentials belong on the approved intake backend, where the notification action runs.

## Vercel projects

These are the observations in `docs/marketing-deployment-discovery.md` from November 4, 2026. Re-identify every deployment immediately before a cutover. The ids below are not a promise that they are still current. This unit did not call Vercel and did not provision a project.

| Project | ID | Root |
| --- | --- | --- |
| total-health-supply | `prj_gp0bPhLpclBufcimD3RxBWgUhpaM` | `apps/web` |
| total-health-supply-wms | `prj_pekM54UCMCQNnvZbaQ4fD0N9bEfi` | `apps/wms` |
| marketing | none | `apps/marketing` is not a Vercel project |

The storefront alias `https://total-health-supply.vercel.app/` was inspected as deployment `dpl_Hp23PcRwbygWq7UcBu3RSamipvWe`, immutable URL `https://total-health-supply-7n3hf6ugc-rume-health-08ebf027.vercel.app`, created October 27, 2026 at 22:42:17 Central. Treat that deployment as a historical rollback candidate only after a fresh `vercel inspect` confirms it is still the production deployment you intend to restore.

## Route, asset, and API ownership

On the composite public origin:

| Surface | Owner |
| --- | --- |
| `/`, practice, landing, and policy pages, `/contact`, `/request-a-quote`, `/how-ordering-works` | Marketing |
| `/robots.txt`, `/sitemap.xml`, `/llms.txt` | Marketing. `/sitemap.xml` is the editorial urlset. It does not list shop URLs. |
| `/studio`, `/api/draft-mode/*`, intake, and marketing revalidate | Marketing |
| Marketing `/favicon-*`, `/site.webmanifest`, `/opengraph-image`, `/_next/*` | Marketing |
| `/products`, `/categories`, `/search`, `/cart`, `/checkout`, `/account`, `/member`, `/sign-in`, `/sign-up`, `/manage`, `/__clerk` | Shop, rewritten |
| `/api/search`, `/api/contact`, `/api/checkout/*`, `/api/shipstation/webhook` | Shop, rewritten |
| Any other `/api/*` | Marketing. Unknown APIs are not proxied. |
| `/shop-static/*` public files, `/shop-static/site.webmanifest`, `/shop-static/opengraph-image`, `/shop-static/catalog/sitemap.xml`, `/shop-static/sitemap-index.xml` | Shop |
| `/products/sitemap/[id].xml` | Shop. The sitemap index lists these shards. It is a sitemap index document, not a urlset of sitemap URLs. |
| `/shop`, `/shop/` | Marketing redirect to `/products` on the public host |

Shop HTML in composite mode cites `/shop-static` icons, manifest, Open Graph, and logo. `app/icon.png` and `app/apple-icon.png` are not in the shop app directory, because Next emits those file conventions ahead of `metadata.icons`. The same bytes remain at `public/icon.png` and `public/apple-icon.png` for standalone. Files the composite HTML cites are also copied under `public/shop-static/`. Root `public/favicon-*.png` stay so standalone URLs and the optimizer URL `/favicon-32x32.png` keep working. `public/site.webmanifest` stays the standalone manifest (`start_url` `/`). The composite manifest is the route `/shop-static/site.webmanifest` (`start_url` `/products`, `scope` `/`).

Standalone shop marketing loaders and routes stay. Business pages are still unpublished, so the shop root sitemap remains the broad urlset until those pages are the public editorial source.

## Indexing

Unset `THS_SITE_INDEXING` means private. Both apps then emit `noindex` and `Disallow: /`, and they do not advertise sitemaps.

`THS_SITE_INDEXING=public` with composite topology:

- Marketing robots allow `/`, `/products`, and `/categories`.
- They disallow `/cart`, `/checkout`, `/account`, `/member`, `/sign-in`, `/sign-up`, `/manage`, `/__clerk`, `/api/`, `/studio`, and `/api/draft-mode`.
- They advertise only `${public}/sitemap.xml` and `${public}/shop-static/sitemap-index.xml`.
- The shop's own `/robots.txt` is `Disallow: /` with no sitemap line and no `X-Robots-Tag`. Rewritten HTML stays indexable when indexing is public.

Direct requests to the upstream host can still return that indexable HTML. A host-matched `X-Robots-Tag` is not used. The marketing rewrite forwards the public Host, and a noindex header chosen from that host would ride back onto the rewritten response. Preventing direct-upstream indexing needs a hosted control that does not trust a forwarded host. That gate is open. Duplicate indexing of the standalone shop origin is not solved.

The loopback sets `THS_SITE_INDEXING=public` so it can prove the public discovery document. That setting is the probe, not the deployment default.

## Gates that block cutover

Do not cut over until the applicable approvals and checks below are complete:

- Explicit approval to provision the marketing Vercel project and to deploy.
- A fresh identification of the current production shop deployment and its immutable URL.
- Published business homepage, practice, and legal pages. Anonymous `/` is still the marketing 404.
- Signed-in shop Clerk through the public origin and WMS staff recovery on its separate host. A synthetic Clerk 500 is not an authenticated journey.
- Verify authorization for shop `/manage` and its backend operations separately. Routing and `noindex` do not grant staff authorization; this migration preserves the existing management implementation.
- Real catalog inventory. The loopback catalog is a read-only local fixture.
- Browser journeys, including cart and account.
- Performance and hosted cache behavior.
- Remote image optimization.
- A hosted rollback rehearsal that restores the immutable previous shop artifact.
- Hosted protection so the upstream host is not indexed on its own.
- Explicit approval to deploy the separate intake backend, plus provisioned server-only intake settings and a verified trusted network source. The local M3 backend proof does not make the cloud intake route available.
- Public payment, shipping, and email success paths in a controlled environment. This unit does not send them.

## Smoke after an approved cutover

Run this only after the gates above are closed and the two deployments are the intended artifacts.

1. Confirm marketing and shop env match the table, and that preview is still `THS_SITE_INDEXING=private`.
2. Fetch `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/shop-static/sitemap-index.xml`, `/shop-static/catalog/sitemap.xml`, and `/products/sitemap/0.xml` on the public origin. Robots allow products and categories, disallow cart and `/api/`, and list the two sitemap URLs. The editorial document is a urlset with no `/products` locs. The shop index is a sitemap index. None of them contain the upstream origin.
3. Fetch one product URL. Canonical and Open Graph use the public origin. Icons, manifest, and logo use `/shop-static`. The HTML has no upstream origin and no root `/icon` convention URL.
4. Fetch `/contact` and confirm it is marketing. Fetch `/` only after the homepage is published.
5. Confirm the cart cookie is host-only, and that an unknown `/api/not-a-shop-route` stays on marketing.
6. In the separately approved controlled intake environment, submit a labeled synthetic request once and recover its receipt through authorized staff access. An unavailable response is a failed intake cutover check. Provider acceptance alone does not prove delivery. Do not send a real customer message as a smoke test.
7. If a smoke check fails, roll back before the new pair remains the public front door.

## Rollback

Changing runtime env and restarting is not a rollback. `assetPrefix`, rewrite destinations, Server Action `allowedOrigins`, and compiled canonical URLs come from the build.

Use one of these:

1. Put the previously identified immutable shop deployment back on the public hostname, and take the marketing deployment off that hostname. Re-identify that deployment first. The October 27, 2026 id above is only a historical observation. Do not point marketing rewrites at a shop that has been restored to standalone.
2. Rebuild and restart both apps with `THS_SITE_TOPOLOGY` unset. Shop `NEXT_PUBLIC_SITE_URL` is the shop origin. Marketing `NEXT_PUBLIC_MARKETING_URL` is the marketing origin and `NEXT_PUBLIC_SHOP_URL` is the shop origin. `THS_SITE_INDEXING` stays `private` for local and preview. Then start both. Restarting the old composite bundles leaves composite URLs in place.

A front-door rollback does not change Convex data, Sanity publication, or the WMS project.

## Local rehearsal

`apps/marketing/scripts/verify-m4-routing.ts` proves the composite checks, then stops only the two Next servers, deletes both `.next` directories, and rebuilds with topology unset. The catalog fixture stays up and is still read-only. The rehearsal expects:

- Public `/products` is the marketing 404, with the marketing not-found copy.
- Private marketing and shop robots disallow `/` and advertise no sitemap. Marketing contact and quote HTML and shop product HTML all emit `noindex`.
- The shop product canonical uses the standalone shop origin.
- Shop icons, manifest, Open Graph, and logo are unprefixed, chunks start at `/_next/static/`, and `/favicon-32x32.png` is still a PNG.

That rehearsal is loopback processes only. It does not call Vercel, change DNS, write Sanity, or select a Convex deployment. Hosted rollback stays open.
