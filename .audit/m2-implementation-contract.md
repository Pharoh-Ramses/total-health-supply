# M2 implementation contract

## CLI continuation authorized by the user

The user is remote and cannot reach the local T3 Preview tab. They asked to continue through the CLI. Production HTTP draft isolation and server refresh have already passed. Proceed with the real development draft import, asset reconciliation, schema validation, and API-based section and publication fixtures. Keep business claims as drafts. Browser-only click-to-edit, Presentation mutation messages, and drag-and-drop remain explicitly unverified and still need review before cutover. The earlier browser-first sequencing no longer blocks this CLI work.

The user authorized execution of the marketing migration. This is the selected contract, not another planning exercise. Implement on M1 commit `08bff31bef17dc10f6a36e45459ceca0615db87d`, stack the M2 PR on `feat/marketing-m1`, and leave both PRs unmerged.

## Synthesis decision

Use candidate A in `.audit/m2-sol-design.md`, corrected by `.audit/m2-design-judgment.md`. Both candidates converged on embedded section arrays. The root agrees with the judge that A better protects imports and draft isolation. Retain candidate B's simple single published index. Drop an approval-digest workflow and slug-lock mechanism. Keep draft-first imports of questionable claims, reserved/unique slugs, stable document identities, and conflict-aware writes.

Model the Domain makes each page the owner of section order and publication. Boundary Discipline keeps preview credentials and public commerce projection behind readers. Make Operations Idempotent requires preserving editor changes on retry. Laziness Protocol removes a reusable-section library and broad approval workflow.

## Required shape

- Typed page documents are `homePage`, `practicePage`, `landingPage`, and `policyPage`. `siteSettings` holds brand/contact/global copy. Testimonials and partners are reusable documents.
- Sections are embedded objects discriminated by `_type`, each with a stable `_key`. Support the approved existing home/practice section shapes and safe rich text.
- Derive query/document types from Sanity schemas. Avoid a second hand-maintained page union. Use one exhaustive renderer mapping with unique page/section/item DOM identities.
- One published-page index drives navigation, directory links, metadata paths, and sitemap. FAQ rendering and JSON-LD use the same visible content.
- Product and promotion references store stable Convex identities. Prices, inventory, costs, client agreements, cart, and checkout never move into Sanity.
- Published queries explicitly select `published`, use no read token, and cache editorial data for 30 seconds. Do not add `use cache` or enable Cache Components solely for this change. Do not cache private/raw commerce rows.
- Draft queries explicitly select `drafts`, disable CDN/shared caching, and use a server-only read token. Validate supported Sanity Presentation capabilities and redirect only to validated local document paths. Disable draft mode explicitly and prevent draft indexing.
- Signed revalidation rejects missing or wrong secrets and invalid project/dataset payloads. TTL remains the bounded fallback until a development webhook is configured.

## First empirical unit

Install compatible Sanity/next-sanity dependencies against the repo's Next 16.2.9 and React 19.2.4. Use current official documentation in `.audit/sanity-nextjs-current.md` and installed package types. Do not use deprecated `previewDrafts` or assume an unsupported SDK option works.

Build one clearly labeled synthetic development page with hero, benefits, and FAQ. Prove Studio add/reorder/remove and Presentation click-to-edit, authenticated draft refresh, anonymous published isolation, publish discovery, and unpublish removal. Keep app read/write tokens out of browser bundles. Studio uses the editor's own login. The current official example gives a Viewer token to the draft browser; this contract deliberately requires a supported server-read/Presentation-refresh path instead. If the installed SDK cannot provide that path, report the exact constraint without claiming live preview or importing the whole business corpus.

The root requests the runtime Viewer credential through private secret delivery. CLI login is available for development import operations. Do not print tokens, copy broad user credentials into the app, or create organization-wide keys. Missing runtime preview credentials need not block schemas, renderers, generation, public reads, or dry-run import work.

## Import and old-content retirement

Default to dry-run. Deterministic IDs and content-addressed asset uploads must make retries resumable without duplicates. Create-if-absent preserves existing editor documents; matching prior imports may be skipped and changed sources become explicit conflicts. Any planned update requires an expected revision. Never use unconditional createOrReplace on an existing draft.

Import the homepage, nine exact practice slugs, three policies, global details, reusable claims, and images. Convert policy HTML into constrained Portable Text and record omissions or unsupported blocks in the manifest. Retain source snapshots for importer provenance without keeping a second runtime content loader.

Keep unverified testimonials, partners, stale offers, and questionable catalog references as drafts or omitted references. Inventory the actual persisted Convex promotion descriptions as well as static defaults using read-only access; do not silently rewrite those records. Synthetic development fixtures may publish clearly labeled safe content. Do not publish business claims or write production datasets without approval.

After development reconciliation, migrate runtime loaders, navigation, metadata, and FAQ JSON-LD to the CMS and remove the hardcoded practice allowlist. Keep contact processing and the M1 contact safety fix intact. Defer the full quote workflow and navigation redesign to M3.

Any new Convex marketing query is read-only, projects public fields before transport, and gets a focused convex-test. Do not run a cloud deployment or `convex dev` against the shared remote. If a new query is needed for live product resolution, record that external deployment dependency and keep unavailable references gracefully hidden. Do not pretend the remote already has a new function.

## Checks and handoff

Use the versioned Bun 1.3.14 binary if system Bun would rewrite unrelated lockfile entries. Run generation checks, marketing lint/typecheck/tests/build, safe route smoke, import dry-run, import retry/conflict checks, and the first editor flow. Keep the PR body and evidence honest about missing credentials, browser infrastructure, remote backend functions, performance, and media.

Commit, push, and open a ready M2 PR with base `feat/marketing-m1`. GitHub source is `Pharoh-Ramses/total-health-supply`. The Origin remote is an inbound mirror. The GitHub app lacks access, while authenticated `gh` has ADMIN access. Use `gh` and a body file. Immediately link any created/pushed PR with `link_pull_request`. Do not merge, deploy, babysit, or watch from the child. Stop after a concise result and leave a review server on port 3002 if possible.

The root will independently review M2. M1's full ten-lane, performance, screenshot, and authenticated-cart gates remain open and still block a final merge-ready verdict, rather than being silently waived.
