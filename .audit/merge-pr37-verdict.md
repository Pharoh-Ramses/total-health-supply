# PR 37 merge verdict

**PASS+NOTES** for exact head `916d56daaa51804a28d63837e0de3beada8e352f` on `feat/marketing-m1` in `/home/ramses/.t3/worktrees/total-health-supply/t3-3486c7ef`. The standalone marketing app can merge while the existing shop stays the front door. This file does not merge, deploy, or cut over.

## Baseline and diff

- `d113f84f88ae42272bd5b47f1f0ee7b2991c58d5` `apps/` children are `apps/web` and `apps/wms`. `apps/marketing` is absent. That commit is the merge-base.
- `git diff --name-status d113f84...HEAD` adds `apps/marketing` plus marketing docs. Shared edits: `.env.example` comment, `AGENTS.md`, `README.md`, `package.json`, `turbo.json`, `bun.lock`.
- `apps/web`, `apps/wms`, and `packages/` have an empty diff. `bun.lock` adds 25 lines for the `@ths/marketing` workspace only.
- Root `dev` also filters `@ths/marketing`. `dev:web` and `dev:wms` stay. `turbo.json` gains `typecheck`. WMS has no `typecheck` script.

## URIError

- `new URL('/products/percent%?campaign=m1#details')` keeps pathname `/products/percent%`. `decodeURIComponent('percent%')` throws `URIError URI error`.
- `916d56d` removes that `/products/` decode. `isShopPathname` keeps pathname, query, and hash.
- `bun run test` includes the regression and prints `marketing public boundaries ok`.

## Commands

Bun `/tmp/bun-1.3.14/bin/bun` from `apps/marketing`. No marketing `.env.local`. `SENDGRID_API_KEY` unset. No message sent.

- `bun run test`: boundaries ok; `contact delivery configuration check passed`.
- `bun run typecheck`: `tsc --noEmit` exit 0.
- `bun run lint`: 0 errors, 1 warning `@next/next/no-img-element` in `brand-logo-mark.tsx`.
- `bun run build` with `NEXT_PUBLIC_MARKETING_URL=http://localhost:3401` and `NEXT_PUBLIC_SHOP_URL=https://shop.example.invalid`: Next.js 16.2.9, 23 pages.
- Client chunk `.next/static/chunks/3aepw3-ej04d3.js` has `NEXT_PUBLIC_MARKETING_URL:"http://localhost:3401"` and `NEXT_PUBLIC_SHOP_URL:"https://shop.example.invalid"`. `process.env.NEXT_PUBLIC_SHOP_URL` count is 0. Unset `NEXT_PUBLIC_SITE_URL` stays a runtime `process.env` read.
- `next start --port 3401` pid 231272. `SMOKE_BASE=http://localhost:3401 bun run smoke` prints `marketing route smoke ok 14 routes`.
- POST `/api/contact` with an `example.invalid` body: `CONTACT_HTTP=503`, static unavailable error. Body and server log omit the email and message.
- Home canonical is `http://localhost:3401`. Shop hrefs use `https://shop.example.invalid` for products, categories, search, cart, account, and sign-in. HTML contains neither `http://localhost:3000` nor `clerk`.
- Server log printed `Error: Internal: NoFallbackError` once. Smoke assertions still passed.
- Pid 231272 is stopped and port 3401 is free. `git status` is clean. This pass is CLI and HTTP only.

## Forge, one read

`origin pr view 37` failed: PR 37 is absent from Origin repo `r_01m0br5nvae4j9nbjnqxv5hnyt`. State came from `gh`.

- Open, mergeable, `headRefOid` matches, `reviewDecision` empty.
- Bugbot `COMMENTED` on `9669f49` with 2 issues. Both threads are resolved: `origins.ts` client env (still on this file) and `links.ts` product decode (outdated). Head uses direct `process.env.NEXT_PUBLIC_*` reads and has no product decode.
- Checks: Cursor Bugbot `IN_PROGRESS` since `2026-11-06T00:50:49Z`. Vercel Preview Comments `SUCCESS`. Shop and WMS Vercel contexts `SUCCESS`; the Vercel comment records both deployments skipped.

## Notes

Shop and WMS source and lock resolutions are unchanged, so this pass did not rebuild them. Browser hydration, authenticated shop/cart, and performance gates in `docs/marketing-evidence/M1/root-review.md` remain open. An in-progress Bugbot and skipped Vercel deploys are not this verdict.
