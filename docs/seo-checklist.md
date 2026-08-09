# SEO launch checklist

Operational checklist for Total Health Supply’s Next.js storefront SEO stack (sitemap, robots, metadata helpers, practice pages, redirects). Use this at launch and when promoting a new environment.

## Launch QA smoke

Run against the target origin (local, preview, or production). Prefer an incognito window so auth cookies do not alter responses.

### Crawl surfaces

- [ ] `GET /robots.txt` — allows `/`, disallows `/admin`, `/api/`, `/account`, `/checkout`, `/cart`, `/sign-in`, `/sign-up`; `Sitemap:` points at absolute `/sitemap.xml`.
- [ ] `GET /sitemap.xml` — sitemap index loads (multi-sitemap: id `0` = static/core, `1..N` = product shards).
- [ ] `GET /sitemap/0.xml` (or equivalent Next multi-sitemap URL) — includes homepage, `/products`, `/categories`, `/contact`, legal paths, and practice solution URLs.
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

- [ ] Each **seeded** practice page (baseline six; all nine after content PRs) returns **200** and renders title/hero content, including a practice-specific hero image (`/images/practices/<slug>.jpg` fallback when CMS media is empty).
- [ ] Trailing-slash form redirects permanently to the non-slash form (e.g. `/medspa-solutions/` → `/medspa-solutions`, status **308**). Next’s default `trailingSlash: false` already 308s site-wide; config also lists high-value practices explicitly next to `/shop`.
- [ ] Nav / footer practice links use non-trailing-slash paths (footer may include DPC before seed has that page).
- [ ] `/shop` and `/shop/` permanently redirect to `/products`.

### View-source metadata & JSON-LD

On homepage, a practice page, a category, and a product detail:

- [ ] `<title>` and meta `description` are present and sensible (not empty defaults only on content pages that have CMS SEO fields).
- [ ] `link rel="canonical"` matches the public path (when wired via `buildPageMetadata` / route metadata).
- [ ] Open Graph / Twitter tags present at least at layout defaults (`og:title`, `og:description`, site name).
- [ ] Homepage (site layout) includes Organization JSON-LD: `script[type="application/ld+json"]` with `@type: Organization`, correct `url`, address, and `sameAs` social links.
- [ ] Homepage includes WebSite JSON-LD with `SearchAction` (`/search?q={search_term_string}`), WebPage JSON-LD, and ItemList JSON-LD when best sellers are present.
- [ ] Homepage meta title/description can be overridden from Payload Homepage → SEO fields.
- [ ] `metadataBase` / absolute URLs resolve to the intended public host (`NEXT_PUBLIC_SITE_URL`).

### Negative checks

- [ ] `/admin`, account, cart, checkout, and sign-in are not listed in public sitemaps.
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
| Out-of-stock products | Prefer no in sitemap | Excluded via `sitemapProductWhere` (`stockStatus != outofstock`) |
| Cart, checkout, account, sign-in/up, APIs, admin | No | `robots.txt` disallow; keep out of sitemap |
| Search (if public) | Optional later | Can add route-level `noIndex` without changing robots |
| Legacy `/shop`, practice trailing slashes | Redirect only | Next default trailing-slash 308 site-wide + explicit practice list and `/shop` → `/products` in `next.config.ts` |

**Canonical host:** set `NEXT_PUBLIC_SITE_URL` to the single public origin (no trailing slash). All absolute sitemap/JSON-LD URLs derive from it.

**Product redirects:** full WooCommerce → Next product slug map (~68k) is **deferred**. Scaffold and comment live in `next.config.ts`; generate a map from export data when cutover requires it. Do not hand-author mass product redirects.

## CMS: re-seed + migrate for practice fields

Practice solution SEO and page sections (CTAs, who-it’s-for, kits, FAQs, `seoTitle` / `seoDescription`, etc.) are Payload-backed.

After pulling schema changes that touch `PracticeSolutions` (or related migrations):

1. Run Payload migrations so new columns/fields exist:
   - `bun run payload:migrate` — **non-interactive**. Clears Payload **dev-push markers** (`batch = -1` in `payload-migrations`) then applies pending files from `migrations/`.
   - Vercel production **builds** run this automatically (`package.json` `build` script).
   - Do **not** set `PAYLOAD_AUTO_MIGRATE=true` on Vercel unless the DB has no `batch=-1` rows — connect-time migrate uses an interactive prompt that hangs serverless.
2. Re-seed practice (and other static) content so defaults and launch copy land in the DB:
   - `bun run payload:seed` — upsert content.
   - `bun run payload:seed:fresh` — only when intentionally wiping/rebuilding seed data (destructive relative to prior seed rows).
3. Confirm admin: open a practice solution, verify new fields, SEO fields, and that the storefront page reflects CMS values (not only code defaults).
4. Re-run practice smoke checks and spot-check sitemap practice URLs after seed.

If a deploy only ships code defaults without migrate/seed, new fields may be missing in admin or empty on the live page until those steps run in that environment.

### “You’ve run Payload in dev mode” on Vercel

That log means the shared DB has a `payload-migrations` row with `batch = -1` (schema was previously **pushed** from local/dev against that database). Production was trying to auto-migrate and hit Payload’s interactive warning.

Mitigation in this repo: connect-time `prodMigrations` is off unless `PAYLOAD_AUTO_MIGRATE=true`; use `bun run payload:migrate` (or the build step) instead.
