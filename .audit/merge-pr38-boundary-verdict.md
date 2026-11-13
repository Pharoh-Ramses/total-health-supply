# PR 38 boundary recheck

PASS+NOTES. `d49a663bc8f6edcefe5b970839a6231bdecdeb60`. The 3c30e54 double-shell 404 does not persist in source or Flight. Merge-safety of the unused marketing app only. No source edits, Sanity writes, sends, or publication. Browser hydration was not run.

## Head

- Worktree `/home/ramses/.t3/worktrees/total-health-supply/t3-98834c9e`, `feat/marketing-m2`, clean, matches `github/feat/marketing-m2`.
- Parent `3c30e54`. Base `github/main` `d6f3281` (PR 37). GitHub MERGEABLE, CLEAN. Head OID matches.
- `git diff 3c30e54..HEAD` is only `(marketing)/not-found.tsx`, `app/not-found.tsx`, and `components/not-found-content.tsx`.
- Mark assertion still holds: `policyHtmlToPortableText("<p><em>Before</strong> after</em></p>")` is one block, one span `Before after`, marks `["em"]`.

## Boundary

Next 16.2.9 `not-found.js` (globalNotFound off): a segment file handles `notFound()` in that segment; root `app/not-found` also covers unmatched URLs.

- `(marketing)/layout.tsx` re-exports `MarketingShell`.
- `(marketing)/not-found.tsx` re-exports content-only `NotFoundContent`.
- `app/not-found.tsx` wraps that content in one `MarketingShell`.
- Compiled group chunk exports `NotFoundContent` only.

## HTTP and Flight

Stale `.next` (19:17) predates the commit (19:19:40), so this run rebuilt. Origins `http://127.0.0.1:3402` and shop `http://127.0.0.1:3000`. Mail, payment, and write variables empty. `.env.local` SHA `131a2608…` unchanged. Read token absent from HTML and RSC. Owned `next start` stopped. Port 3402 is free. Checker: `.audit/pr38-boundary-check.py`.

Document statuses: `/` 404, `/definitely-missing-merge-check` 404, `/missing/nested/path` 404, `/contact` 200 canonical `http://127.0.0.1:3402/contact`, `/studio` and `/studio/presentation` 200. The dynamic slug's RSC response is 200 and still carries digest `NEXT_HTTP_ERROR_FALLBACK;404`.

Visible SSR, scripts ignored:

- `/` and the missing slug: `html#__next_error__`, zero header, footer, `main-content`, skip, and 404 copy.
- Unmatched nested path: one header, one footer, one `main-content`, one primary nav, one skip, one 404 heading.
- `/contact`: one shell, no 404 copy.
- Studio: `#sanity` / `NextStudio`, zero rendered marketing chrome.

Flight on those same responses:

- Matched 404s: tree is `(marketing)` then the page digest. The rendered child is the group shell. That router's `notFound` is the content div (one 404 heading, no skip, no header). Root `notFound` is a separate slot: one shell plus the same copy. It is not the group's fallback.
- Unmatched path: tree is `/_not-found`, no group layout, no digest. SSR is the global shell. The root slot serializes one shell and does not add a second rendered header.
- `/contact`: same content-only group slot, untriggered.
- Studio: one root `notFound` flight row, absent from the studio body.

The two skip literals in a matched 404 payload are the group shell and the root fallback slot.

## Notes

- Initial HTML for `notFound()` on a matched route is still the Next error document. Hydrated chrome was not observed. That stays a browser and launch check.
- Shop stays the front door. `/`, practice, and policy stay unpublished. Studio login was not exercised.
- Open Bugbot thread "404 nests marketing chrome twice" is the 3c30e54 comment and is still unresolved. This head's Flight does not match that nesting. "Product IDs miss most catalog items" stays open; this tree still calls `getPublicHighlights(24)`. `getPublicHighlightsByIds` and `orderCuratedHighlights` belong to M3 / PR 39 and were not backported.
- `reviewDecision` empty. One read: Bugbot COMPLETED/NEUTRAL, Vercel Preview Comments SUCCESS, both Vercel project statuses SUCCESS.

PR https://github.com/Pharoh-Ramses/total-health-supply/pull/38, head d49a663bc8f6edcefe5b970839a6231bdecdeb60, checks and reviews Bugbot NEUTRAL, Vercel SUCCESS, reviewDecision empty.
