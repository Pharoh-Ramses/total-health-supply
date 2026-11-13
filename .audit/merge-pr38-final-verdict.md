# PR 38 final recheck

FAIL. `3c30e54db691af39e0da8d152b4c6f0a262a9893`. The mark-tag fix holds. Matched-route 404s nest two marketing shells, so chrome is not exactly once on `/` or a missing slug. Merge-safety of the unused marketing app only. No source edits, Sanity writes, sends, or publication.

## Head

- Worktree `/home/ramses/.t3/worktrees/total-health-supply/t3-98834c9e`, branch `feat/marketing-m2`, clean, matches `github/feat/marketing-m2`.
- Ancestor of `d6f328129a38e3d4b4ab35bf2a3e6f14aca3f8f3` (PR 37 on main). GitHub base `main`, MERGEABLE, CLEAN. Head OID matches.
- `git diff 73c08e9..HEAD` is five files: group layout re-export, new `components/marketing-shell.tsx`, `app/not-found.tsx` wrap, `html-policy.ts` close guard, `verify-cms.ts` assertion.

## Mark parser

- `/tmp/bun-1.3.14/bin/bun -e` import of `policyHtmlToPortableText("<p><em>Before</strong> after</em></p>")` returned one block, one span `Before after`, marks `["em"]`.
- `bun x tsx scripts/verify-cms.ts` printed `marketing cms checks ok`. `bun run typecheck` passed. `bun run lint` on those five files passed.

## Production HTTP

- `bun run build` with `NEXT_PUBLIC_MARKETING_URL` and `NEXT_PUBLIC_SITE_URL` `http://127.0.0.1:3402`, `NEXT_PUBLIC_SHOP_URL` `http://127.0.0.1:3000`. Write, mail, and payment variables set empty. Next.js 16.2.9. `apps/marketing/.env.local` SHA unchanged. Its read token was not printed and was absent from the HTML.
- `next start --hostname 127.0.0.1 --port 3402`. Stopped that process. Port 3402 is free.
- `/` and `/definitely-missing-merge-check`: HTTP 404, `html#__next_error__`, no rendered header, footer, or skip link. The `(marketing)` shell's inner router `notFound` is a second full shell (skip, header, primary nav, `main-content`, footer) around the 404 copy. `HTTPAccessFallbackBoundary` renders that `notFound` in place of the page and keeps the layout. Two shells. JavaScript was not executed.
- `/missing/nested/path`: HTTP 404. Rendered markup has one skip, one header, one `aria-label="Primary"`, one `main-content`, and one footer. The logo label appears twice because header and footer each use `SiteLogo`.
- `/contact`: HTTP 200, canonical `http://127.0.0.1:3402/contact`, one rendered shell. The 404 copy is absent from the markup.
- `/studio` and `/studio/presentation`: HTTP 200, NextStudio markup, no rendered marketing chrome. The root router still carries one not-found flight row, and that row is absent from the studio body.

## Open threads

- Four older Bugbot threads, plus the bare-404 and unmatched-close threads, are resolved.
- Unresolved "Product IDs miss most catalog items" remains. This head still filters `getPublicHighlights(24)`. On `github/feat/marketing-m3`, `getPublicHighlightsByIds` keeps 50 ids and `orderCuratedHighlights` orders them. That is the M3 fix.
- Unresolved "404 nests marketing chrome twice" matches this recheck and is the failure.
- `origin pr view 38` once: Origin PR 38 is not in repo `r_01m0br5nvae4j9nbjnqxv5hnyt`.
- GitHub `reviewDecision` is empty. Bugbot COMPLETED/NEUTRAL on this head. Vercel Preview Comments SUCCESS. Vercel `total-health-supply` and `total-health-supply-wms` SUCCESS.

## Notes

- Shop stays the front door. This marketing app is not deployed. Unpublished `/`, practice, and policy pages still 404. Studio login, browser, and live CMS were not exercised.
