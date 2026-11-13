# Verify M2 editing and publication through the CLI

The user wants an editable Sanity marketing app while shop, WMS, and Convex keep commerce authority. They are remote and explicitly chose CLI continuation instead of local Studio login. Complete the remaining functional section and publication checks through the real Sanity API and local app. Browser click-to-edit, Presentation messages, and drag-and-drop remain deferred; do not claim those from CLI results.

Work yourself in `/home/ramses/.t3/worktrees/total-health-supply/t3-98834c9e`, branch `feat/marketing-m2`, committed head `fba7b51` or its full equivalent. You are the sole writer there for this unit. The root will not edit that checkout while you work. Do not create another branch or checkout or start subagents. PR https://github.com/Pharoh-Ramses/total-health-supply/pull/38 targets `feat/marketing-m1` and remains unmerged.

Read `/home/ramses/.agents/skills/poteto-mode/SKILL.md`, the global pstack rule, relevant TypeScript and installed Next.js guides, and `/home/ramses/Code/total-health-supply/.audit/m2-implementation-contract.md`. Use the settled schemas, section renderer, and index. No new architecture exercise or test framework.

## Verified starting state

There are 23 imported business drafts, 9 images, and 0 published business documents in project `ls1p5cep`, dataset `development`. The import and retry receipts are in `docs/marketing-evidence/M2/`. The root independently matched every business draft's live revision and source hash against `import-retry-live.json`. Do not change any of those documents or assets.

Imported unpublished references use the root id, `_weak: true`, and `_strengthenOnPublish.type` inferred from the import plan. Schema fields remain strong. The CLI validator reports only 37 `reference.not-published` markers. Do not publish business claims or weaken relationships to clear those markers. The dataset is not clean.

The local production server is already at `http://localhost:3002` from the existing build. The server-only Viewer token is in ignored `.env.local`; the CLI user token is distinct and available via `sanity exec ... --with-user-token`. Real HTTP draft reads, private no-store headers, public isolation, cookie disable, and token exposure checks already pass. No further token request or user login is needed.

## One bounded, rerunnable CLI unit

Add a focused command/script for actual section and publication behavior. Keep it concise and reuse existing schema/query helpers. Do not add it to the normal local-only marketing test command. Check actual client project/dataset and local origin before writes. Use Bun 1.3.14 at `/tmp/bun-1.3.14/bin/bun`.

Use separately named deterministic synthetic fixtures, clearly labeled as development checks with provenance, and fail if existing fixture data has been edited outside the expected shape. Preserve existing business documents, labeled fixtures, and preview secrets. Keep re-runs safe and mutations revision-guarded where the API supports it.

Prove these behaviors against real data and the app:

1. Edit the synthetic draft hero. Add a benefit section, reorder non-hero sections, and remove the added section. Keep exactly one leading hero and stable keys. Read the stored result after each change. Anonymous users must not see draft changes.
2. Use the official Actions API for publishing, rather than copying a draft to its published id. A parent fixture may reference a second owned synthetic landing page. Prove publication is blocked while that target is unpublished, then publish the labeled target, publish the parent, and check that the published reference is strengthened. Do not use imported testimonials or partners as dependencies.
3. Prove the published fixture renders anonymously with its final heading and section order, and that the published index discovers it. For a local sitemap discovery check, the main labeled fixture may temporarily have `seo.noIndex: false` in the development dataset; keep any dependency fixture noindex. This is only the local app, with no deployment or real business claim. Retract the main fixture afterward.
4. Unpublish only that owned main fixture using the Actions API, preserving recoverable draft content. Verify the published version disappears, the local route and index/sitemap stop advertising it, and the draft survives. Leave the retained draft noindex. Do not delete assets or business data. A dependency fixture may remain clearly labeled and noindex if safely unpublishing it would require unrelated reference edits. State retained fixture scope exactly.
5. Check the real reserved and duplicate slug validations through the actual schema helper and live CLI client or file-based CLI validation. Do not create permanent invalid business documents. The existing helper is exported as `uniqueSlugMessage`.
6. Re-query all 23 business draft ids and compare their revisions and hashes with the starting snapshot. They and the nine assets must remain unchanged, with no published business ids.

Use the exact installed `@sanity/client` types. `PublishAction` supports `draftId`, `publishedId`, `ifDraftRevisionId`, and `ifPublishedRevisionId`. `UnpublishAction` supports `draftId` and `publishedId` and preserves a draft if one does not already exist. Since unpublish lacks a revision field, validate owned provenance and expected content immediately before it, run this unit as the sole fixture writer, and retain a recoverable draft. This fixture-only lifecycle is already authorized by the executed plan and the user's CLI instruction; do not ask another confirmation for that controlled test.

Primary docs:
https://www.sanity.io/docs/http-reference/actions
https://www.sanity.io/docs/apis-and-sdks/js-client-mutations

The public editorial fetch TTL is 30 seconds, and a local Sanity webhook callback is not configured. Test the real cache behavior. If you time publish-to-public or removal visibility, read benchmark-checklist and principle-explain-the-number first. Record cache state, what starts/stops the clock, and the actual observed result. A bounded HTTP poll is allowed for this integration check. Do not claim a broad site speedup, LCP result, or hosted CDN result from it. If a page or sitemap fails the plan's 60-second visibility gate, report and fix the smallest demonstrated cause using installed Next.js contracts. Do not silently loosen the limit or fake visibility with draft cookies. Do not configure a public webhook or deploy without the user's later approval.

## Scope and finish

No browser tools, imported business edits, business publication, Convex mutations or deployments, new credentials, merge, deploy, domains, customer messages, force-push, CI watcher, or nested delegation. Keep credentials, cookies, capability URLs, and secret values out of logs. No dumping app logs containing preview query strings. No destructive cleanup outside the owned synthetic main fixture's authorized unpublish.

Store a sanitized receipt and concise evidence under `docs/marketing-evidence/M2/`, with exact commands, retained fixture ids, real section/publication results, cache observations, and remaining browser gates. Run focused checks, typecheck, lint, and relevant local tests. App or schema changes require a production build and restarting only this checkout's local server, then rechecking affected HTTP behavior. Do not rerun unrelated suites without cause.

Review your diff, commit, push to remote `github` on the existing branch, link the existing PR as the next call after takeover and push, and update its body with actual results. Stop after the bounded unit and concise handoff. No babysitting or lingering. Final line: `PR <full URL>, head <SHA>, checks and reviews <state>`.
