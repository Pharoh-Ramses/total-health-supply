# SEO launch checklist

Operational checklist for Total Health Supply’s Next.js storefront SEO stack (sitemap, robots, metadata helpers, practice pages, redirects). Use this at launch and when promoting a new environment.

## Launch QA smoke

Run against the target origin (local, preview, or production). Prefer an incognito window so auth cookies do not alter responses.

### Crawl surfaces

- [ ] `GET /robots.txt` — allows `/`, disallows `/admin`, `/manage`, `/api/`, `/account`, `/checkout`, `/cart`, and Clerk auth routes; `Sitemap:` points at absolute `/sitemap.xml`. AI crawlers (`GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, and others) are explicitly allowed on public pages.
- [ ] `GET /llms.txt` — plain-text storefront summary for answer engines.
- [ ] `GET /sitemap.xml` — core urlset includes homepage, `/products`, `/categories`, `/contact`, legal paths, and practice solution URLs.
- [ ] `GET /products/sitemap/0.xml` (and further shards when the catalog is large) — product detail URLs only. Empty catalog may omit product shards.
- [ ] Product shard sitemaps only list published, catalog-visible, non-`outofstock` products (spot-check a few URLs).

### Practice pages

Canonical paths omit trailing slash. Redirects for all nine high-value slugs live in
`next.config.ts` (`PRACTICE_REDIRECT_SLUGS`). **HTTP 200 smoke** only applies to
slugs present in `defaultPracticeSolutionSlugs` / seed for the deployed stack:

| Path | In baseline defaults/seed | Notes |
| --- | --- | --- |
| `/medspa-solutions` | yes | Baseline |
| `/obgyn-solutions` | yes | Baseline |
| `/sud-solutions` | yes | Baseline |
| `/assisted-living-solutions` | yes | Baseline |
| `/concierge-medical-solutions` | yes | Baseline |
| `/laboratory-solutions` | yes | Baseline |
| `/peptides-iv-solutions` | after content PRs | Redirect kept; 200 only once seed/defaults land |
| `/urgent-care-solutions` | after content PRs | Redirect kept; 200 only once seed/defaults land |
| `/direct-primary-care-solutions` | after content PRs | Redirect kept (footer may already link); 200 once seed/defaults land |

Full practice list (all nine returning 200 + in sitemap/nav) is complete after
practice content PRs land and migrate/seed run in the environment.

- [ ] Each **seeded** practice page (baseline six; all nine after content PRs) returns **200** and renders title/hero content, including a practice-specific hero image (`/images/practices/<slug>.jpg`).
- [ ] Trailing-slash form redirects permanently to the non-slash form (e.g. `/medspa-solutions/` → `/medspa-solutions`, status **308**). Next’s default `trailingSlash: false` already 308s site-wide; config also lists high-value practices explicitly next to `/shop`.
- [ ] Nav / footer practice links use non-trailing-slash paths (footer may include DPC before seed has that page).
- [ ] `/shop` and `/shop/` permanently redirect to `/products`.

### View-source metadata & JSON-LD

On homepage, a practice page, a category, and a product detail:

- [ ] `<title>` and meta `description` are present and sensible.
- [ ] `link rel="canonical"` matches the public path (when wired via `buildPageMetadata` / route metadata).
- [ ] Open Graph / Twitter tags present at least at layout defaults (`og:title`, `og:description`, site name). Default share image from `app/opengraph-image.tsx` (1200×630). Product pages override with the product image.
- [ ] Homepage (site layout) includes Organization JSON-LD: `script[type="application/ld+json"]` with `@type` including `Organization` and `MedicalOrganization`, correct `url`, address, `contactPoint`, and `sameAs` social links.
- [ ] Homepage includes a `@graph` of WebSite JSON-LD with `SearchAction` (`/search?q={search_term_string}`), WebPage JSON-LD, FAQPage JSON-LD, and ItemList JSON-LD when best sellers are present.
- [ ] Product detail includes Product JSON-LD with `offers` (`Offer` or `AggregateOffer`), `priceCurrency`, availability, and BreadcrumbList.
- [ ] Category and catalog index pages include CollectionPage JSON-LD; contact includes ContactPage JSON-LD.
- [ ] Visible breadcrumbs on catalog, category, product, contact, legal, and practice pages.
- [ ] Homepage meta title/description come from static homepage defaults in `lib/content/homepage-defaults.ts`.
- [ ] `metadataBase` / absolute URLs resolve to the intended public host (`NEXT_PUBLIC_SITE_URL`).

### Negative checks

- [ ] `/manage`, account, cart, checkout, and sign-in are not listed in public sitemaps.
- [ ] Private surfaces remain disallowed in robots (prefix rules cover trailing-slash variants for those paths).

## GSC handoff (when Google accounts are available)

Do this only after production DNS and HTTPS are stable and smoke checks pass.

1. **Property** — Create or confirm a Google Search Console URL-prefix or domain property for the live host (e.g. `https://totalhealth.supply`).
2. **Ownership** — Verify via DNS TXT, HTML file, or meta tag as agreed with infra; document who holds access.
3. **Sitemap submit** — Submit `https://<host>/sitemap.xml`. Wait for “Success” / discovered URL counts; re-submit after large catalog imports.
4. **URL Inspection** — Spot-check homepage, 2–3 practice pages, 2–3 products: “URL is on Google” or “Indexing allowed” with no block from robots/canonical.
5. **Coverage / Pages report** — After first crawl window, review excluded reasons (noindex, not found, redirect, soft 404). Fix systemic issues before content expansion.
6. **Change of address** (if retiring an old domain/host) — Use GSC change-of-address only when permanent redirects from the old host are already live.
7. **Access** — Share property with marketing/ops; keep service account or owner list updated in the team password/ops vault.

## Indexation policy summary

| Surface | Index? | How enforced |
| --- | --- | --- |
| Homepage, practice solutions, legal, contact | Yes | Sitemap + default `index,follow` |
| Catalog index (`/products`), categories, in-stock/backorder product detail | Yes | Sitemap product filter + metadata |
| Out-of-stock products | Prefer no in sitemap | Excluded from product sitemap shards (`stockStatus != outofstock`) |
| Cart, checkout, account, sign-in/up, APIs, merchandising | No | `robots.txt` disallow; keep out of sitemap |
| Search (if public) | Optional later | Can add route-level `noIndex` without changing robots |
| Legacy `/shop`, practice trailing slashes | Redirect only | Next default trailing-slash 308 site-wide + explicit practice list and `/shop` → `/products` in `next.config.ts` |

**Canonical host:** set `NEXT_PUBLIC_SITE_URL` to the single public origin (no trailing slash). All absolute sitemap/JSON-LD URLs derive from it.

**Product redirects:** full WooCommerce → Next product slug map (~68k) is **deferred**. Scaffold and comment live in `next.config.ts`; generate a map from catalog export data when cutover requires it. Do not hand-author mass product redirects.

Practice solution SEO and page sections live in static defaults under `apps/web/lib/content`. After changing those files, re-run practice smoke checks and spot-check sitemap practice URLs.
