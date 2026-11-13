# PR 38 merge verdict

PASS+NOTES. Merge-safety of the unused marketing app only. Not cutover approval. No source edits, Sanity writes, sends, or publication.

## Head

- Worktree `/home/ramses/.t3/worktrees/total-health-supply/t3-98834c9e`, branch `feat/marketing-m2`.
- HEAD `73c08e9f8a38126a7f18e3869da04be8f06d6c55` matches `github/feat/marketing-m2`. Clean tree.
- Parents: `9fcf45fc96fc296d59059ac779846cc8ea116155` (prior M2) and `d6f328129a38e3d4b4ab35bf2a3e6f14aca3f8f3` (`github/main`, merge of PR 37).
- Reflog: `merge github/main` by ort. Not a force-push. GitHub PR base is `main`, mergeable, head OID matches.
- Local `main` is stale at `d113f84f88ae42272bd5b47f1f0ee7b2991c58d5` and is an ancestor of `github/main`. Ancestry below uses `github/main`.
- `origin pr view 38` failed: PR 38 is not in Origin repo `r_01m0br5nvae4j9nbjnqxv5hnyt`. Forge reads used `gh`.

## Diff

- `git diff 9fcf45f HEAD` is only `apps/marketing/lib/links.ts` (drop `decodeURIComponent` on `/products/`) and the percent-path assertion in `verify-public-boundaries.ts`. Same hunks as `916d56daaa51804a28d63837e0de3beada8e352f`. No other feature change in the main merge.
- `git diff --name-status d6f3281 HEAD -- apps/web apps/wms packages/backend` is empty. Shop and WMS source are unchanged. The remaining diff is `apps/marketing`, `docs/marketing-evidence/M2`, and `bun.lock`.

## Fresh checks (Bun 1.3.14)

From `apps/marketing`, origins `http://127.0.0.1:3402` and `http://127.0.0.1:3000`. Mail, payment, and write tokens were empty in the child env. `apps/marketing/.env.local` was not modified. Viewer token was never printed. No Sanity or Convex write.

- `bun run test` passed: public boundaries (including `percent%`), contact delivery 503 with no SendGrid key, CMS, groq-js reference omission, import apply.
- `bun run typecheck` passed.
- `bun run build` passed. Next.js 16.2.9. `/` and `/contact` and `/sitemap.xml` revalidate 30s. Slug, draft, revalidate, `llms.txt`, and Studio stay dynamic.
- Owned `next start` on `127.0.0.1:3402` only. Stopped both processes. Port 3402 is free.

Anonymous production responses:

- `/`, `/urgent-care-solutions`, `/privacy-policy`: 404. No draft heading leak.
- `/contact`: 200. Canonical `http://127.0.0.1:3402/contact`.
- Published fixtures `/m2-editor-preview` and `/m2-draft-isolation-check`: 200. No zero-width stega, no `drafts.` ids, no viewer token. `data-sanity` anchors are present (12 and 2).
- `/sitemap.xml` lists contact only. No urgent-care, privacy, fixtures, or shop URLs. `/robots.txt` disallows `/products` and `/studio`. `/llms.txt` points search at `127.0.0.1:3000`.
- Missing `SANITY_API_READ_TOKEN`: `GET /api/draft-mode/enable` is 503, no bypass cookie.
- Viewer token loaded, fake preview secret: 401 `Invalid secret.`, no bypass cookie. This is the Viewer token, not the CLI editor login.
- `POST /api/revalidate` with no secret: 503 `missing-secret`.
- `POST /api/contact` empty: 400. Complete body and no SendGrid key: 503. No send.
- `GET /api/draft-mode/disable?path=https://evil.example` redirects to `/` and expires `__prerender_bypass`. `path=/m2-editor-preview` returns that slug. `path=/contact` falls back to `/` because `contact` is not a CMS slug.

## Unresolved Bugbot claims

Both GitHub threads are still unresolved. The current tree already fixes them.

1. Null GROQ holes. At `73a443b` the projections were raw `items[]->` and `practices[]->`. Since `89557ea`, `queries.ts` wraps practices, testimonials, and partners in `array::compact`. `scripts/verify-reference-resolution.ts` evaluates `PAGE_BY_PATH_QUERY` with groq-js against missing refs and requires `practices:[]` and no `items:[null]`. This run printed `unresolved CMS references are omitted`. Renderers still assume non-null items; the query drops the holes before render.

2. Strong refs to draft-only targets. `import-plan.ts` `plannedReference` sets `_weak` and `_strengthenOnPublish.type` when the target is not planned for publish. `verify-import-apply.ts` asserts that, and its in-memory store rejects a strong ref whose id is absent. `import-first-live.json` left `drafts.homePage` and nine practice creates as `conflict` (the recorded non-existent published id was `page-951b6c7d…`). After `bf64f55`, `import-resume-live.json` created the homepage and nine practices; `import-retry-live.json` skipped all 23 business drafts. `cli-lifecycle.json` at `9fcf45f` records publish of a weak ref while the target was unpublished as HTTP 409 `documentReferenceDoesNotExistError`. Those lifecycle files are unchanged by this merge. Not re-run, and no business draft was published for this check.

`import-validation.json` still has exit 1, 37 `reference.not-published` markers (30 testimonial, 3 partner, 4 page) and no other codes. That blocks publishing those drafts. It does not block this merge.

## Notes, not blockers

- Business `/`, practice, and privacy stay unpublished, so they 404. Shop remains the front door. Studio login, Presentation, click-to-edit, browser, performance, Clerk, hosted cache, and a marketing Vercel project were not exercised.
- GitHub `reviewDecision` is empty. One read: Bugbot COMPLETED/NEUTRAL; Vercel Preview Comments SUCCESS; both Vercel project statuses SUCCESS. The Vercel comment says those deployments were skipped.
- CLI lifecycle evidence remains the `9fcf45f` receipt. This merge did not change that script.
