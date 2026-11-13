# PR 39 merge verdict

PASS+NOTES. `6d350c5fcd5814cf14f17a753cabaed8d5a549f7`. Recoverable contact and quote intake can merge. The shop stays standalone. Cloud intake is not deployed. This review did not merge.

## Head

- Worktree `/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3`, branch `feat/marketing-m3`, clean.
- Parents: `ffbdba68d180f4633f085718310ae30f61a7fd2b` and `6a4156e4fff809b08fbf6d246f0c115ba83928df`.
- GitHub PR 39 base `main` is `6a4156e4fff809b08fbf6d246f0c115ba83928df`. Head OID matches. `mergeable` true, `mergeable_state` unstable. Local `main` and `origin/main` are still `d113f84`. `github/main` matches the PR base.
- `origin pr view 39` does not see this repo (`r_01m0br5nvae4j9nbjnqxv5hnyt`). The forge read used `gh`.

## Resolution

- Versus `ffbdba6`, the merge changes nine marketing files. The group layout re-exports `MarketingShell`. That shell passes `solutionLinks={[]}`. Root `not-found` wraps the shell around `NotFoundContent`. The `(marketing)` not-found stays content-only, so a matched route keeps one shell.
- Main's unmatched-close mark guard and the percent-href assertion are in this tree. Marketing cms checks and eslint on those nine files passed. Source has no conflict markers.
- `apps/web` is unchanged. Backend commerce modules are unchanged. Schema adds only `intakeRequests`, `intakeBuckets`, and `intakeQuota`. New `convex/http.ts` is intake-only. The repo has no `.github` workflow that deploys Convex.

## Checks this run

Bun 1.3.14. Inherited Convex selectors were unset. `packages/backend/.env.local` was `anonymous:anonymous-agent` at `http://127.0.0.1:3220` and `http://127.0.0.1:3221`, and it stayed that way. The loopback push used that anonymous deployment only.

- Backend `bun run test`: domain, woo-transform, intake boundary, vitest 36/36, including 12 intake tests. `tsc --noEmit` passed.
- Marketing `bun run test`: public boundaries, intake, cms, reference resolution, and import apply. `tsc --noEmit` passed.
- `apps/marketing/scripts/verify-m3-loopback.ts` exited 0: `m3 loopback ok anonymous-agent receipt k971dmtph88w09k33g6wh436ys8hpn3a`.
- Contact recorded, replay, and a 409 conflict that kept the original message. Concurrent posts were one recorded and one replay for `k97b2ssm740gv5t9f6tnk1x1z18hpvm7`. Five unauthorized calls returned 401 and added no receipt. Recent headers omitted email and message. After restart, receipt `k971dmtph88w09k33g6wh436ys8hpn3a` and notice `unconfigured` remained. Function env was `INTAKE_BEARER` only. Public `storefronts:stats` succeeded. Public `intake:accept`, `listRecent`, `read`, and `notify` were rejected. Ports 3220, 3221, and 3003 were closed afterward.
- The script rewrote `docs/marketing-evidence/M3/loopback.md` and `loopback.json`. Both were restored, so the committed evidence still describes the older `5e9167d` run. No commit.

## Boundaries

- `accept`, `read`, `listRecent`, and `notify` are internal. Each HTTP route checks the bearer before the private read or write.
- WMS list and receipt pages, the portal layout, and the template call `requireWmsAccess()` before the private readers. Recent rows are receipt, kind, time, notice, and label (subject or organization). The reader drops objects carrying email, message, or canonical. Signed-in staff UI was not opened.
- `getPublicHighlightsByIds` calls existing `storefronts.getListingsByIds` (50 ids; `storefronts.ts` is unchanged from main). `parsePublicHighlight` drops wholesale and stock fields. A read-only call `orderCuratedHighlights(["c","a","missing","b","a"])` against highlights ordered b, a, c returned products a, b. No new catalog query was deployed. The PR 38 curated-products thread stays open until this PR lands.
- Loopback pages: `/contact`, `/request-a-quote`, and `/how-ordering-works` were 200. `/`, `/urgent-care-solutions`, and `/privacy-policy` were 404.

## Not claimed

Cloud intake, a signed-in staff session, browser behavior, and performance remain launch gates. Mail was not sent. Vercel shop and WMS deployments were skipped; those statuses read SUCCESS, and Vercel Preview Comments is SUCCESS. Cursor Bugbot is IN_PROGRESS on this head. Its comment on `01598d27`, "Staff mail drops customer reply address" (`discussion_r4486803445`), is fixed: `notify` sets `reply_to` at `intake.ts` line 207, and the intake test asserts it. `reviewDecision` is empty. No PR reply was posted.
