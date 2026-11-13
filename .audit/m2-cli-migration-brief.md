# Finish the live M2 CLI migration

The user wants an editable Sanity marketing app while the shop, WMS, and Convex keep commerce authority. The user is remote and cannot see the local Preview tab. They explicitly asked to continue through the CLI. This supersedes the earlier browser-first sequencing. Finish the development draft import and CLI reconciliation now. Browser click-to-edit, Presentation mutation messages, and drag-and-drop must remain visibly unverified for later review.

Work yourself in the existing checkout `/home/ramses/.t3/worktrees/total-health-supply/t3-98834c9e`, branch `feat/marketing-m2`, committed head `555f75698ddb6f004e581537d9dcec871d8a3355`. You are its sole writer for this task. Do not make a new checkout or branch, touch the main checkout, or start subagents. The root will not edit here while you work.

Read the global pstack rule, `/home/ramses/.agents/skills/poteto-mode/SKILL.md`, relevant TypeScript and installed framework guides, and `/home/ramses/Code/total-health-supply/.audit/m2-implementation-contract.md`. The architecture is settled. Do not redesign the CMS or repeat planning.

## Current state and real failure

The production server runs at `http://localhost:3002` using the existing build. HTTP draft enable/read/refresh/disable, anonymous isolation, private no-store production headers, and token exposure checks have passed. The Viewer token is correctly configured in ignored `.env.local`, and the Sanity CLI user login can write. No further token or browser sign-in request is needed for this task.

The root ran `bun run import:apply` against project `ls1p5cep`, dataset `development`. It uploaded nine local practice images and created thirteen drafts. Ten page creates returned conflicts with no revision. The sanitized receipt is `docs/marketing-evidence/M2/import-first-live.json`, copied from the root's `.audit/m2-live-import-first.json`.

A direct replay of the homepage create established the actual error: `Document "drafts.homePage" references non-existent document "page-951b6c7d0f3d7553f9e85fbddc8e98984843502acfa47b96c797944c21d9eb25"`. The importer uses strong references to unpublished root ids. The current `isImportRevisionConflict` also mistakes every HTTP 409 for a revision conflict and hides this rejection. Fix both root causes.

Sanity's primary documentation explains the proper draft references and strengthening on publication:
https://www.sanity.io/docs/studio/reference-type
https://www.sanity.io/docs/content-lake/content-migration-cheatsheet

Use `_weak: true` with appropriate `_strengthenOnPublish` metadata for references to known unpublished targets. Retain root document ids, not `drafts.` ids, in references. Do not permanently weaken schema relationships to get the import through. Assets already exist and keep normal strong asset references. Record or omit genuinely unknown link targets. If target type is needed, derive it from the existing import plan rather than guessing every page is a practice page. Validate the exact installed SDK error shape so real revision mismatches conflict and missing-reference or other mutation failures report their actual cause.

There are two uncommitted root changes you must preserve and include in your coherent fix commit: `scripts/import-content.ts` now checks the actual client target is exactly `ls1p5cep` and `development` before any apply, and the first live receipt file above. The temporary diagnostic script has been removed.

## Complete and prove the import

1. Add a focused failing-before regression for the real missing-reference failure, then fix draft references and 409 classification. Prefer the actual planner and realistic adapter behavior. The existing memory store did not enforce reference existence, so do not repeat that blind spot.
2. Run dry-run and resume the real apply in the development dataset. Reuse the nine images and thirteen completed drafts. No unconditional replace or overwrite of editor changes. If a source change alters an already imported draft hash, inspect the live provenance and original receipt; use an explicit revision only for an unchanged import-owned draft. Never authorize a published patch.
3. Run the same real import a second time. Reconcile ids, counts, image references, and provenance. It must create no duplicates and upload no additional identical assets. Keep all business documents as drafts. Only labeled synthetic fixtures may be published.
4. Run the installed Sanity CLI document validator against the actual development documents and schema. `sanity documents validate --project ls1p5cep --dataset development --yes --format json` is available. Store sanitized reports and fix real imported-document errors. Separate system/preview capability records and intentional negative-test fixtures from business validation; do not call the whole dataset clean if it is not. Validate duplicate and reserved slug behavior with file-based fixtures or the actual schema, rather than creating permanent invalid business records.
5. Inspect actual persisted Convex promotions read-only for the manifest. The existing shop public Convex URL is `https://cheerful-crow-480.convex.cloud/`, found in the main checkout's `apps/web/.env.local`. Do not read or print other env values. Use only existing public queries and record ids and relevant descriptions or flags. Never write Convex, push a backend, or run convex dev. Do not pretend the static defaults inventory proves the live rows.
6. Verify draft content and images through the real local app where possible. Reuse the existing preview checker or a guarded labeled fixture. No browser tools. If app code changes, rebuild the local production server and rerun relevant HTTP checks. Do not dump server logs containing preview capability query strings.

The user also wants CLI equivalents for section edit/add/reorder/remove and publication tests. If these fit the bounded unit, exercise them on a separately labeled deterministic synthetic fixture, with revision guards and recoverable content. Use the official Actions API for publish behavior where applicable, so `_strengthenOnPublish` is exercised. Do not publish any imported business page, quote, partner claim, promotion, or policy. If publication or unpublish tests need a separate unit, say so and return after the reconciled draft import instead of expanding indefinitely.

## Boundaries

Only the development dataset is authorized. Do not create organization-wide tokens, copy CLI tokens into the app/browser, print credentials or preview secrets, modify other documents, send messages, deploy, merge, change domains, force-push, or watch CI. Retain all existing safeguards and unrelated work. Any unpublish operation is limited to an owned labeled synthetic fixture and must preserve recoverable draft content; do not delete business data or assets.

Use Bun 1.3.14 at `/tmp/bun-1.3.14/bin/bun`. Run relevant tests, typecheck, lint, and build if framework/schema code changed. Generate schema/query types when schema changes. Update M2 evidence and the PR body with actual live receipts, omissions, and remaining browser gates. Commit and push a coherent unit to `github` on the existing branch. PR https://github.com/Pharoh-Ramses/total-health-supply/pull/38 targets `feat/marketing-m1`; link it as the next call on takeover and after push. Stop after the checks, push, and concise handoff. No polling, babysitting, or lingering.

Final line: `PR <full URL>, head <SHA>, checks and reviews <state>`.
