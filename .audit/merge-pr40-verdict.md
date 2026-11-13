# PR 40 merge verdict

PASS+NOTES. `a7fe1d5d3d74c59404d3197bc3a14ec39a35d237`. Composite routing, cart, assets, discovery, and the private standalone rebuild survive the merge onto main `39d3134`. The existing shop stays the public front door. This review did not merge or deploy.

## Head

- Worktree `/home/ramses/.t3/worktrees/total-health-supply/t3-513ad13e`, branch `t3/m4-native-routing-foundation`, clean, matches `github/t3/m4-native-routing-foundation`.
- Parents `e84b06ae450e48a0b68a7ea4cb93983f2118f052` and `39d3134b73043db863806ee3d96906fe8bff557f`. `github/main` is that second parent. Local `main` is still `d113f84`.
- GitHub PR 40 base is `main`. Head OID matches. State OPEN, MERGEABLE, `mergeStateStatus` UNSTABLE. `reviewDecision` empty.

## Resolution

- Versus `e84b06a`, the merge changes eight marketing files. The group layout re-exports `MarketingShell`. Group `not-found` re-exports content-only `NotFoundContent`. Root `not-found` wraps that content in one shell. `html-policy.ts` and those not-found modules match main. No conflict markers.
- `solutionLinks={[]}` is set only in `apps/marketing/components/marketing-shell.tsx`. Studio remains `app/studio`, outside the `(marketing)` group.
- `apps/marketing/lib/links.ts` blob `3bd2749e740c47583676ba8ae496045669fc4088` matches `e84b06a`. `classifyPath` appends `search` and `hash` and does not decode the pathname.
- `policyHtmlToPortableText("<p><em>Before</strong> after</em></p>")` is one span, text `Before after`, marks `["em"]`.
- `readSiteTopology({})` is standalone. Rewrites, `assetPrefix`, the shop image path, and rewritten public origins are applied only when topology is `composite`. Empty or `private` indexing is noindex. Explicit `public` stays indexable unless the page sets `noIndex`. `(manage)/layout.tsx` sets `noIndex: true`, so merchandising stays `noindex, nofollow, nocache` when indexing is public.

## Checks this run

Bun 1.3.14 from this worktree. `apps/marketing/scripts/verify-m4-routing.ts` exited 0. `startingHead` is `a7fe1d5d3d74c59404d3197bc3a14ec39a35d237`. 58 checks, 0 failures. Public `http://127.0.0.1:3002`, shop `http://127.0.0.1:3000`, catalog fixture `http://127.0.0.1:3222`. Allowed reads 31, rejected writes 0, persistence none, cloud proxy false. Ports 3000, 3002, and 3222 were closed afterward.

- Management listings stayed noindex. Both social images were `http://127.0.0.1:3002/shop-static/opengraph-image`.
- The add action set a host-only `ths-cart` cookie (`path`, `httponly`, `samesite`, no `Domain`). The quantity update rendered 4. A foreign Origin returned 500 with the request CSRF diagnostic and no replacement cart cookie.
- Private standalone rebuild: marketing `/products` was 404, contact, quote, and product stayed noindex, both robots used `Disallow: /`, and shop chunks stayed on `/_next/static/`.
- Marketing `bun run test`, marketing `tsc --noEmit`, and `packages/site-routing` tests passed. `/products/percent%?campaign=m1#details` kept the percent sign, query, and hash.
- The script rewrote `loopback.md` and `loopback.json`. Both were restored to SHA-256 `55bafef449a8eac28cc9c8a8e39d21b743d922ad60548e76184fbe271e29745d` and `a2851900148aad113384d733d3e0058e29f24b560cb4f5c98ec441439ec490d3`. HEAD was unchanged. Receipt: `/home/ramses/Code/total-health-supply/.audit/merge-pr40-loopback.json`.

## Threads

Two Bugbot threads, both resolved, both written on `d52f8eb`. The product quote control, categories empty state, and account memberships link use `ZoneLink` for `/contact`. Composite marketing config sets `NEXT_PUBLIC_SHOP_URL` to the validated public origin. The loopback check passed while the process environment still named the upstream. The posted Bugbot review is still that `d52f8eb` comment. No unresolved thread was open on this read.

## Notes

Browser hydration, performance, live publication, live catalog, cloud intake, signed-in Clerk, hosted upstream protection, and a marketing Vercel project remain launch gates. Account and payment responses were HTTP 500 from the synthetic Clerk key. Anonymous `/` is still the marketing 404. `/manage` authorization is the existing gate; this merge adds merchandising metadata and does not add an admin claim. Matched `notFound()` can still return initial `html#__next_error__` without server-rendered chrome. Those modules match the merged parent, and this run did not parse Flight. This review did not call Vercel. The PR comment shows shop `total-health-supply` and WMS only, both deployments skipped.

One read: Bugbot IN_PROGRESS, Vercel Preview Comments SUCCESS, shop and WMS statuses SUCCESS, `reviewDecision` empty.

PR https://github.com/Pharoh-Ramses/total-health-supply/pull/40, head a7fe1d5d3d74c59404d3197bc3a14ec39a35d237, checks and reviews Bugbot IN_PROGRESS, Vercel SUCCESS, reviewDecision empty.
