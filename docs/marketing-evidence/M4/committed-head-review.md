# M4 committed-head review

Cross-model re-check of the management social-image fix. Application source was not edited. No subagents, deploys, cloud writes, or browser sessions were started.

## Reviewed HEAD

`7325f9597544556a1906e2cba03ea24011d46424` on `t3/m4-native-routing-foundation`.

That commit is docs on top of application fix `a7066c18fdd5a8f89a4d142c6fc6910cde810279`. The source range reviewed is `256e6b618f93f451f6ebaaafbe50ea9ac51ab8a9..a7066c18fdd5a8f89a4d142c6fc6910cde810279`.

`apps/web/app/(manage)/layout.tsx` now exports `buildPageMetadata({ title: "Merchandising", noIndex: true })` and sets `metadataBase` from `getSiteUrl()`. `noIndex: true` still resolves to `index: false`, `follow: false`, `nocache: true`, and a googleBot `noindex`/`nofollow`, including when site indexing is public. No page under `(manage)` exports its own metadata, so Next's shallow merge does not replace those robots or Open Graph fields.

Installed Next 16.2.9 `mergeStaticMetadata` uses `app/opengraph-image` only when the segment's `openGraph` or `twitter` object does not own `images`. The shared builder sets both image lists to `shopOwnedAssetPath("/opengraph-image", topology)`. Composite topology makes that `/shop-static/opengraph-image`. A relative image is resolved against the segment `metadataBase`. With `metadataBase` set, the localhost social-image fallback in `resolve-opengraph.js` does not apply. Standalone builds delete the topology variables, so the same helper stays on the unprefixed path.

The probe change in that range requires both `og:image` and `twitter:image` on `GET /manage/listings` to start with `${publicOrigin}/shop-static/opengraph-image`, and the HTML must not contain `localhost`.

## Command and result

From `/home/ramses/.t3/worktrees/total-health-supply/t3-513ad13e`, with Bun 1.3.14:

```
/tmp/bun-1.3.14/bin/bun apps/marketing/scripts/verify-m4-routing.ts
```

Exit 0. The probe recorded `startingHead` `7325f9597544556a1906e2cba03ea24011d46424`, which is this commit. Public origin `http://127.0.0.1:3002`. Shop upstream `http://127.0.0.1:3000`. Catalog fixture `http://127.0.0.1:3222`. 58 checks, 0 failures. Ports 3000, 3002, and 3222 were clear after the process-group cleanup, and no `next start` process remained.

Management results on the public origin:

- `management listings stay noindex`: status 200, robots `noindex, nofollow, nocache`, googlebot `noindex, nofollow`, no `x-robots-tag`, no catalog writes.
- `management social URLs stay on the public origin`: both images `http://127.0.0.1:3002/shop-static/opengraph-image`.

Private standalone rebuild also passed: marketing released `/products`, contact, quote, and product HTML stayed `noindex`, both robots documents disallowed crawling, and shop chunks stayed on `/_next/static/` with no `/shop-static/` prefix. Foreign Origin `https://invalid.test` returned 500 with the request-specific CSRF diagnostic and no replacement cart cookie.

The earlier Bun pass started at `256e6b6` while `a7066c1` was still uncommitted. This run is the clean committed-source pass. The pre-fix failure narrative stays in [final-review.md](./final-review.md). `loopback.md` and `loopback.json` now store this receipt.

## Data source

The catalog is a probe-owned read-only loopback fixture. It answers Convex `POST /api/query` for an allowlist and rejects mutations, actions, and unknown calls. This run: allowed reads 31, rejected unknown reads 0, rejected writes 0, persistence none, live inventory false, cloud proxy false. No Convex deployment was selected. Inherited deployment, mail, payment, and shipping variables were emptied before Next loaded local env files. Sanity was an anonymous published read of `ls1p5cep/development`. Anonymous `/` stayed 404. Account and payment responses were 500 from the synthetic Clerk key. That is not signed-in shop or WMS behavior. The cart proof is the labeled synthetic row, not warehouse inventory.

## Finding

Resolved for this local loopback: management social images use the public `/shop-static/opengraph-image` URL, and management `noindex` plus the private standalone rebuild remain intact.

## External gates

Still open. This pass is not a migration approval, a stack merge approval, or a cutover.

- Approved business publication. Anonymous `/` remains the marketing 404.
- Sanity Studio UI and Visual Editing.
- Signed-in shop Clerk and WMS staff recovery. Account and payment 500s are the synthetic Clerk key.
- Dedicated live intake backend and server-only intake settings.
- Real catalog and warehouse inventory. This catalog is the local fixture.
- Shop `/manage` authorization. Routing and `noindex` do not authorize merchandising mutations. The listings form was not submitted.
- Browser journeys, media, and performance.
- Hosted cache, upstream protection, and hosted rollback.
- Remote image optimization.
- Operator review and an explicit deployment approval. Existing shop and WMS preview checks are not this composite origin.

## Decision trail

The last M4 row in `/home/ramses/Code/total-health-supply/.audit/marketing-migration.tsv` (`2026-11-06T00:31:36Z`) names `a7066c1` and `7325f95` and says the next pass verifies committed source. Commit times `18:30 -0600` match that UTC stamp. The row correctly left the committed-source pass for this review. It was not rewritten.
