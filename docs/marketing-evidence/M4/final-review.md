# M4 final independent review

## Root resolution after this review

The defect recorded in the historical sections below was fixed in application commit `a7066c18fdd5a8f89a4d142c6fc6910cde810279`. The management root uses the shared page metadata builder with `noIndex: true` and sets `metadataBase` from the configured site origin. The probe requires both management Open Graph and Twitter images to use the public `/shop-static/opengraph-image` URL.

The clean committed-source pass is [committed-head-review.md](./committed-head-review.md). Reviewed HEAD `7325f9597544556a1906e2cba03ea24011d46424`. From this worktree, `/tmp/bun-1.3.14/bin/bun apps/marketing/scripts/verify-m4-routing.ts` exited 0: 58 checks, `startingHead` equal to that commit, management `noindex, nofollow, nocache`, both social images `http://127.0.0.1:3002/shop-static/opengraph-image`, the mocked cart, CSRF rejection, and the private standalone rebuild. An earlier Bun pass started at `256e6b6` while the fix was still in the working tree. That limitation is historical.

The management social-origin finding is resolved for this local loopback. The historical sections keep the original failure. `loopback.md` and `loopback.json` now store the `7325f95` receipt. This resolution is not a browser, hosted deployment, or stack merge verdict.

## Historical independent finding

The sections below are the independent review written before application commit `a7066c1`. They record the localhost social-image failure. Later loopback receipts replaced `loopback.md` and `loopback.json`. This narrative is the retained failure record.

Reviewer pass on `t3/m4-native-routing-foundation`. Application behavior was not edited in that pass. No subagents, worktrees, deploys, or cloud writes were started. Browser interaction was not run.

## Verdict

One application defect remains. The management root layout emits `noindex`, and the same HTML emits Open Graph and Twitter image URLs on `http://localhost:3000`. That is the Next metadataBase fallback, not the composite public origin.

The rest of the process-owned production loopback passed under Bun 1.3.14: routing, public composite metadata and discovery, private standalone `noindex`, the mocked product cart, and the local rollback rebuild. This is not a public cutover, not live inventory, and not a merge recommendation for the PR stack.

## Reviewed source

Application head when the probe read `git rev-parse HEAD`: `1e070f87b299ba60e14a79057b5573690bd44ef2`.

That commit adds unconditional `noindex` on `apps/web/app/(manage)/layout.tsx`. The evidence commit that adds this report is its child. The receipt's `startingHead` stays `1e070f8` because the probe records HEAD before this evidence commit. This commit does not change application behavior.

Earlier receipt `docs/marketing-evidence/M4/loopback.json`, as committed in `d430f64`, still says `startingHead` `9520a3b02e1ab948b5bc424f73ad138a0f64058f`. That file recorded the private-indexing fix while HEAD was still the parent. It is not a clean run of `1e070f8`. This review replaces it.

Root's lint and typecheck claim for `1e070f8` was not repeated here. The executed check is the Bun loopback.

## Commands

From `/home/ramses/.t3/worktrees/total-health-supply/t3-513ad13e`:

```
/tmp/bun-1.3.14/bin/bun apps/marketing/scripts/verify-m4-routing.ts
```

Bun 1.3.14. The script's `process.execPath` is Bun, so `next start` receives `--preload` for the shop request hook. This run did not use `bun x tsx` and did not pass `--preload` to Node.

The probe kept its env scrub, read-only catalog fixture, free-port selection, current-failure receipt, and process-group cleanup. Ports 3000, 3002, 3222, and 3411 were clear after the run. No Convex deployment was selected. Catalog protocol was local `POST /api/query`. Allowed reads 31. Rejected unknown reads 0. Rejected writes 0. Cloud proxy false. Sanity reads stayed anonymous published `ls1p5cep/development`.

Two runs:

1. After the read-only `/manage/listings` noindex check, before the social-origin check. Exit 0. 57 checks. Public `http://127.0.0.1:3002`, upstream `http://127.0.0.1:3000`, fixture `http://127.0.0.1:3222`. That receipt was overwritten by the second run.
2. After `management social URLs stay on the public origin` was added. Exit 1. 58 checks. One failure. Receipts: `loopback.md` and `loopback.json` in this directory. Shop builds compiled in about 7.6s and marketing builds in about 14s, including the standalone rebuild.

A separate standalone `next start` on `127.0.0.1:3411`, using the rollback build the first loopback left on disk, returned the same localhost image URLs. That process was stopped. It is supporting evidence. The committed receipt is the second composite loopback.

## Defect for root

`apps/web/app/(manage)/layout.tsx` is its own root layout. Its metadata sets `robots: { index: false, follow: false, nocache: true }` and does not set `metadataBase`. `apps/web/app/(site)/layout.tsx` sets `metadataBase` from `getSiteUrl()`, and those routes do not wrap `/manage`. `apps/web/app/opengraph-image.tsx` is an app-directory file convention. With no Open Graph images on the management layout, Next resolves that file against the fallback origin.

Installed Next 16.2.9 prints: `metadataBase property in metadata export is not set for resolving social open graph or twitter images, using "http://localhost:3000"`. The composite shop build log and composite shop start log both contain that line (`/tmp/m4-routing/shop-build.log`, `/tmp/m4-routing/shop-start.log`).

Reproducer is the loopback command above. Public `GET /manage/listings` through the composite origin:

- status 200
- robots meta `noindex, nofollow, nocache`
- googlebot meta absent
- `x-robots-tag` absent
- body contains `Retail listings` and `Save listing`
- `og:image` and `twitter:image` are `http://localhost:3000/opengraph-image?69bd1daae3076105`
- shop request log: two `GET /manage/listings` lines, both `no-action`, no `POST /manage`
- catalog write rejections stayed 0
- synthetic wholesale `77.77` was absent

The same image URL was in the standalone HTML from port 3411. Product HTML on the public origin passed `shop metadata uses public shop-static assets`, including the absence of `localhost:3000`. The leak is the management root layout.

Setting `metadataBase` to the public origin would replace the localhost host. The unprefixed `/opengraph-image` file convention would still be the image unless management metadata supplies a `/shop-static` image or the file convention moves under the site segment. Product pages already emit `/shop-static/opengraph-image` from page metadata. This review does not make that change.

## What passed on the failing run

Public composite contact and quote HTML: `index, follow`. Public product HTML: `index, follow`, canonical and icons under the public origin and `/shop-static`. Private standalone rebuild: contact, quote, and product HTML `noindex`, both robots documents `Disallow: /` and no sitemap line. Marketing `/products` became the marketing 404. Standalone shop chunks returned to `/_next/static/` and the legacy icon stayed a PNG.

Composite robots allow `/products` and `/categories` and disallow cart, checkout, account, member, sign-in, sign-up, manage, `__clerk`, `/api/`, studio, and draft mode. Editorial sitemap, catalog sitemap, sitemap index, and product shard 0 were valid and contained no upstream or private-path leak. `/llms.txt` stayed on marketing. Stale `NEXT_PUBLIC_MARKETING_URL` and `NEXT_PUBLIC_SHOP_URL` did not appear in marketing navigation. Cart cookie stayed host-only. Foreign Origin `https://invalid.test` returned 500 with the request-specific CSRF diagnostic and no replacement cart cookie. Account and payment returned 500. That is the synthetic Clerk key.

The three contact controls named in the earlier review are `ZoneLink` in source. Composite marketing config still replaces both public URL values from the validated public origin. Those two older findings stay closed on this run.

Anonymous `/` remained the marketing 404. No business page was published. No management form was submitted.

## Comment and suppression scan

No new `eslint-disable`, `@ts-expect-error`, `@ts-ignore`, or `as any` appears in the branch diff. Existing narrative comments in shop `next.config.ts`, shop `robots.ts`, and shop `sitemap.ts` were left in place. This pass did not spawn a comment subagent.

## Open gates

These stay open after the defect above:

- Shop `/manage` authorization. The listings document is reachable with HTTP 200 and the form shell. `noindex` and routing do not grant staff access. Backend management mutations were not called.
- Direct upstream indexing. Composite shop robots disallow all, and this probe does not add a host-matched `X-Robots-Tag`.
- Unpublished homepage, practice, and legal pages.
- Signed-in Clerk and WMS staff recovery.
- Live Convex catalog and warehouse inventory. The fixture is mocked.
- Dedicated intake backend deployment and server-only intake settings. Local M3 persistence is a different deployment.
- Browser interaction, media, and performance. No exact-head browser or performance verdict exists.
- Remote image optimization.
- Hosted cache, hosted upstream protection, and hosted rollback.
- Marketing Vercel project provisioning and any production deploy. Existing shop and WMS preview checks are not this composite origin.

Receipts: `loopback.md`, `loopback.json`, and `cutover-runbook.md`.
