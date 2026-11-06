# THS marketing migration plan

Move the current THS marketing experience into `apps/marketing` with Sanity visual editing.
Keep the shop in `apps/web`, warehouse operations in `apps/wms`, and commerce authority in Convex.
Preserve the brand and existing public URLs while fixing the customer-facing issues in the [site audit](marketing-site-audit.md).
Execute M1, M2, M3, and M4 in that dependency order. These are proposed work units, not opened PRs.
This document plans the migration. Application code and production routing have not changed.

## How to read this

One box is one unit of work. Every box names the evidence that checks it. Check a box only when its evidence exists, a file, a log line, a screenshot, a test run, or a SHA. The body is a how-to. The appendices explain and record.

Run `/home/ramses/.agents/skills/poteto-mode/playbooks/autopilot-stack.md` when executing the stack. The operator lands the verified PRs. No owner merges or changes production routing. This plan records the work and its evidence gates. It does not itself grant permission to implement, merge, publish, or deploy; use the user's instructions in the active session to establish authorization.

Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

## Program checklist

### Arm the program

- [ ] Record the execution baseline SHA and the [audit](marketing-site-audit.md) in the decision trail before implementation.
- [ ] Read the execution playbook, swarm skill, opening-a-PR playbook, technical-writing skill, TypeScript skill, and installed Next.js guides. Use `git show origin/main:AGENTS.md` for repo instructions. Skills currently live outside the repo under `/home/ramses/.agents/skills`; do not invent trunk paths for them.
- [ ] For a long unattended execution, configure the audit cadence equivalent to `/loop 1h` using available orchestration tools. Do not claim a timer exists unless it was actually created. A bounded attended run needs a checkpoint after each unit.
- [ ] At each checkpoint re-read the execution playbook, inspect actual owner changes and evidence, and report a status message only for a new result, blocker, or decision. Record the checkpoint in `.audit/marketing-migration.tsv`.
- [ ] On a user hold, stop all owner writes. Stop at verified PRs. Obtain approval before deployment or domain cutover.

### Spawn owners

- [ ] Assign one owner to each PR scope below. M1 starts from trunk. M2 stacks on M1, M3 on M2, and M4 on M3. Start no unrelated rewrite.
- [ ] Blocking first steps. Inventory routes, audit baseline content, use the existing Sanity project `ls1p5cep` in Rume Health, create a development dataset, and read the installed Next.js guides before integration. Use the verified IDs and current origins in [deployment discovery](marketing-deployment-discovery.md).
- [ ] Independent workstreams. Source inventory and UX review can run independently. Shared routing, content schemas, import scripts, and renderer changes stay with one owner per PR.
- [ ] Shared mutable state. Use isolated checkouts for implementation owners. Give each verifier an isolated fixture dataset and test backend. Never let parallel lanes edit one Sanity document or send real customer messages.
- [ ] Smallest safe decomposition. Keep app extraction, CMS integration, UX and lead improvements, and routing cutover in four coherent units. Each unit ends with the observable checks below.
- [ ] Preserve existing local changes in `packages/backend/package.json`, `.agents/`, and `packages/backend/verification/`. Do not include them by accident.
- [ ] M1 through M4 are review-gated where they introduce user or editor interactions. Return screenshots and a short video before merge.

### PR mechanics, for every PR

- [ ] Resolve the forge. Use Origin if available and able to resolve the repo; otherwise use `gh`. Record the choice.
- [ ] Open each PR against its actual dependency branch. Link every created or pushed PR with the T3 linking tool immediately. Do not create any PR as part of merely writing this plan.
- [ ] Run lint, typecheck, and targeted tests once before the PR-facing push. Add missing workspace typecheck tasks in M1.
- [ ] Read and run available deslop guidance before commit and no-comments guidance before code review. If required tooling is unavailable, record that limitation without claiming it ran.
- [ ] Assess automated findings against evidence. Fix proven defects. Recheck the affected behavior after a fix.
- [ ] Rebase the root onto current trunk and children onto their actual parent branch when necessary. Preserve independently reviewable changes.

### Verdict and merge, for every PR

- [ ] Run the unit, live, and perf checks at the code-ready head. The live block names ten scenarios; schedule them in batches within actual concurrency capacity, on the configured Grok worker model.
- [ ] Have an independent reviewer check the diff and receipts. Findings need reproducible evidence. Do not turn a documented baseline failure into a claimed pass.
- [ ] Reverify changed behavior after fixes. Reuse evidence only when the shipping playbook's patch-id rule allows it.
- [ ] Return the verified stack to the operator. Do not merge. Production deployment and domain changes need explicit approval.

### Boot recipe, for every live lane

- [ ] Check out the exact PR head in the lane environment. Record the trunk or parent baseline SHA beside it.
- [ ] Install with the repo's Bun lockfile using `bun install --frozen-lockfile`. Use development credentials and isolated fixtures.
- [ ] Start the existing shop on 3000, WMS on 3001 only when needed, and marketing on 3002. Run `bun run dev:backend` only against the test backend. Wait for real ready signals.
- [ ] Configure the lane-specific Sanity dataset and preview origin. Keep preview tokens, email credentials, and integration secrets server-only. Use a controlled mailbox for email tests.
- [ ] Drive the real UI with T3 `preview_*` tools or the installed browser control skill. Start with `preview_status`, use owned tabs, and close tabs created for checks. The cursor-team-kit control-ui skill is not available in this session; do not claim it ran.
- [ ] Save lane screenshots under `docs/marketing-evidence/<PR>/<lane>.png` and logs under the corresponding PR directory. Use recording tools for review videos when available; record missing recording capability as an incomplete review gate.
- [ ] For performance probes, use production builds and the same machine, fixtures, cache state, and browser conditions. Run trunk then head in alternating order. Read the benchmark-checklist skill before measuring.

## Extract the marketing application (M1)

**Depends on.** None.

**Files.**

- [ ] Create `apps/marketing/package.json`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, and `eslint.config.mjs`.
- [ ] Create `apps/marketing/app`, `components`, `lib`, `content`, and `public` from the audited marketing subset.
- [ ] Edit root `package.json`, `turbo.json`, and `bun.lock`. Add marketing dev and workspace typecheck scripts.
- [ ] Update `AGENTS.md` and `README.md` with the new app and ports.

**Build.**

- [ ] Create `@ths/marketing` on port 3002 using the repo's installed Next.js and React versions. Use the root `apps/*` workspace discovery; add marketing to the explicitly filtered dev command.
- [ ] Preserve the brand assets, style tokens, fonts, nine practice pages, contact, and three policy slugs. Keep the live shop serving its current paths during extraction.
- [ ] Build a marketing-only layout with no Clerk provider, cart cookie read, cart mutation, Square SDK, or ShipStation credentials. Product highlights link to shop product pages and use a narrow server-side public query.
- [ ] Introduce explicit public-origin and shop-origin helpers and typed link targets. Use hard navigation for cross-app destinations. Keep temporary source duplication confined to this extraction and remove legacy editorial ownership in M4.
- [ ] Add a route manifest and runnable route-smoke script to enumerate owners, expected status codes, canonical paths, and asset paths. Keep schema and application scaffolding buildable without requiring production credentials.

**You see.**

- [ ] Marketing renders independently at localhost:3002 while the existing shop continues to work on 3000. The logo, practice images, and fonts load.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Run `bun run lint`, `bun run typecheck`, and `bun run test` through Turbo after adding workspace typecheck support. Add behavior checks for origin-aware links and route ownership, rather than snapshotting component internals.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7` at the PR head, with `reasoning_effort=xhigh` and `fastMode=false`, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Open the same homepage and urgent-care page at baseline and head; preserve essential copy and destinations while recording intentional shell changes. Save `docs/marketing-evidence/M1/lane-1.png`. Pass when the route manifest passes and intended differences are recorded.
- [ ] Lane 2. Open each of the nine existing practice URLs directly; each has its expected title and image. Save `docs/marketing-evidence/M1/lane-2.png`. Pass when all nine pages resolve correctly.
- [ ] Lane 3. Open all three policy URLs; content and canonical slug remain intact. Save `docs/marketing-evidence/M1/lane-3.png`. Pass when all three documents remain readable.
- [ ] Lane 4. Follow the marketing Shop supplies link into the shop and return through the brand link; each app receives the correct URL. Save `docs/marketing-evidence/M1/lane-4.png`. Pass when no link accidentally points to the wrong origin.
- [ ] Lane 5. Use marketing without signing in; no Clerk setup or cart read is required to render. Save `docs/marketing-evidence/M1/lane-5.png`. Pass when public marketing is independent of shop authentication.
- [ ] Lane 6. Search by a SKU through the marketing search handoff; the encoded query reaches shop search. Save `docs/marketing-evidence/M1/lane-6.png`. Pass when the shop receives the exact requested term.
- [ ] Lane 7. Open mobile navigation at 390px and desktop navigation at 1280px; links remain reachable and the page has no horizontal overflow. Save `docs/marketing-evidence/M1/lane-7.png`. Pass when navigation is usable at both viewport sizes.
- [ ] Lane 8. Load logo, practice imagery, fonts, and Open Graph image at marketing's own origin; responses are valid assets. Save `docs/marketing-evidence/M1/lane-8.png`. Pass when all required assets load from configured paths.
- [ ] Lane 9. Run the app with no optional catalog connection; editorial content remains readable with a useful shop CTA. Save `docs/marketing-evidence/M1/lane-9.png`. Pass when no blank card or internal instruction appears.
- [ ] Lane 10. Create a cart in the unchanged shop, visit marketing, then return; quantities and account state remain intact. Save `docs/marketing-evidence/M1/lane-10.png`. Pass when the shop cart remains unchanged.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Marketing homepage LCP, transferred JavaScript bytes, and request dependency on Clerk at baseline and head.
- [ ] Probe. Run five interleaved baseline/head browser probes under the same production-build conditions. Save raw results, cache conditions, fixture IDs, and screenshots alongside the lane receipts. Use the benchmark-checklist skill to confirm the probe measures completed work.
- [ ] Baseline. Record baseline values first. Use trunk for M1 and the verified parent for dependent units, and record the original trunk result where equivalent behavior exists. No timing values were measured during this planning audit.
- [ ] Rule. Fail if median LCP worsens by more than 20% under matched conditions. Require zero Clerk requests initiated by the marketing shell. Record bytes and explain any increase; do not treat extraction as a speedup without equivalent work.

**Review gate.** The operator reviews before merge.

- [ ] Save desktop and mobile screenshot evidence under `docs/marketing-evidence/M1/review/`.
- [ ] Record a 30 to 60 second video showing this PR's customer or editor interaction.
- [ ] Present screenshot and video evidence to the operator and record their review. Keep the PR merge-ready until the operator lands it.

**Merge.**

- [ ] Obtain an independent clean verdict at the exact head SHA and finish automated review triage.
- [ ] Rebase as required by the execution playbook and retain verdicts only when its patch-id rule applies.
- [ ] Hand the verified PR and dependency information to the operator. Do not merge or deploy.

## Add Sanity page building and migrate approved content (M2)

**Depends on.** M1.

**Files.**

- [ ] Create `apps/marketing/sanity.config.ts`, `sanity.cli.ts`, and `sanity/schemaTypes/**`.
- [ ] Create `apps/marketing/app/studio/[[...tool]]/page.tsx`, CMS query and preview modules, generated types, and section renderers.
- [ ] Create deterministic content-import and manifest-check scripts under `apps/marketing/scripts`.
- [ ] Replace copied static editorial loaders in `apps/marketing/lib/content` after the imported content is verified.

**Build.**

- [ ] Define `siteSettings`, `homePage`, `practicePage`, `landingPage`, `policyPage`, `testimonial`, and `partner` schemas. Reserve commerce, API, Studio, and asset namespaces so editable slugs cannot shadow system routes.
- [ ] Define approved hero, practice directory, benefits, image-and-text, ordering steps, promotion-reference, product-collection, workflow-kit, testimonial, partner, FAQ, quote-CTA, and rich-text sections. Derive frontend types from schemas and use an exhaustive renderer registry.
- [ ] Keep stable product and promotion references in Sanity; resolve only public Convex values. Keep costs, negotiated prices, inventory changes, carts, and checkout outside the CMS.
- [ ] Seed existing content and assets with deterministic IDs and a dry-run manifest. Import uncertain testimonials, partner claims, stale promotions, and questionable catalog references as drafts. Keep a record of every transformed policy block.
- [ ] Inventory existing Convex promotion rows as well as static defaults. Record promotion identities in the manifest, including the seeded description that contains internal merchandising text. Keep commercial promotion authority in Convex and prevent unapproved copy from being exposed by the marketing reference renderer. Do not claim a static import fixes persisted records.
- [ ] Enable authenticated Sanity Presentation preview, click-to-edit, and section reorder/add/remove. Read the installed Next.js draft-mode guide. Validate preview redirects, keep tokens server-only, exclude drafts from public caches, and authenticate revalidation.
- [ ] Discover published pages for routing, navigation, metadata, sitemap, and FAQ JSON-LD. Retire the copied hardcoded practice allowlist. Implement published-content caching and deletion/unpublish invalidation; fail clearly on missing mandatory CMS setup.

**You see.**

- [ ] An editor changes copy, adds and reorders approved sections, previews a draft, and publishes a page without a frontend deployment. Anonymous visitors see only published content.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Add targeted checks for reserved and duplicate slugs, section validation, draft isolation, deterministic import retries, reference resolution, and shared visible-FAQ/JSON-LD data. Run marketing lint, typecheck, and tests plus the import dry-run.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7` at the PR head, with `reasoning_effort=xhigh` and `fastMode=false`, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Compare an imported existing practice page with its baseline; preserve approved content and record every deliberate content cleanup. Save `docs/marketing-evidence/M2/lane-1.png`. Pass when the approved import manifest reconciles with the baseline.
- [ ] Lane 2. Edit a hero heading through Presentation; the draft preview changes while the anonymous page remains unchanged. Save `docs/marketing-evidence/M2/lane-2.png`. Pass when draft edits remain isolated until publish.
- [ ] Lane 3. Add a benefit section, reorder it, and remove it; the preview follows all three changes. Save `docs/marketing-evidence/M2/lane-3.png`. Pass when editor actions render correctly without unsupported sections.
- [ ] Lane 4. Publish a valid new landing page; direct navigation and sitemap discovery work without a code deployment. Save `docs/marketing-evidence/M2/lane-4.png`. Pass when the page is reachable and discoverable.
- [ ] Lane 5. Attempt duplicate slugs and reserved paths such as checkout and studio; Studio rejects invalid publishing. Save `docs/marketing-evidence/M2/lane-5.png`. Pass when both reserved and duplicate paths are blocked.
- [ ] Lane 6. Repeat a section type; DOM heading and accordion IDs remain unique and only the page hero supplies H1. Save `docs/marketing-evidence/M2/lane-6.png`. Pass when all IDs are unique and the heading hierarchy is valid.
- [ ] Lane 7. Run the same content and asset import twice in the fixture dataset; counts and manifest identities remain unchanged. Save `docs/marketing-evidence/M2/lane-7.png`. Pass when the retry makes no duplicate documents or assets.
- [ ] Lane 8. Unpublish a page and remove a navigation reference; anonymous navigation and sitemap stop advertising it and the old URL responds appropriately. Save `docs/marketing-evidence/M2/lane-8.png`. Pass when unpublished content disappears after authenticated invalidation.
- [ ] Lane 9. Make a referenced product unavailable or archive it in isolated fixtures; the collection hides the card or provides a useful shop alternative. Save `docs/marketing-evidence/M2/lane-9.png`. Pass when no broken or stale transactional card is shown.
- [ ] Lane 10. Inspect anonymous responses and browser assets after preview use; no draft copy, secret token, acquisition cost, or private client price appears. Save `docs/marketing-evidence/M2/lane-10.png`. Pass when public data remains restricted to published editorial and public catalog fields.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Publish-to-public visibility time and homepage LCP. Baseline is the M1 static app; its lack of live CMS publication is explicitly recorded.
- [ ] Probe. Run five interleaved baseline/head browser probes under the same production-build conditions. Save raw results, cache conditions, fixture IDs, and screenshots alongside the lane receipts. Use the benchmark-checklist skill to confirm the probe measures completed work.
- [ ] Baseline. Record baseline values first. Use trunk for M1 and the verified parent for dependent units, and record the original trunk result where equivalent behavior exists. No timing values were measured during this planning audit.
- [ ] Rule. For the new CMS path, fail if a successful publish does not appear publicly within 60 seconds under the test setup. For equivalent published pages fail if median LCP worsens by more than 20% versus M1. Record CMS fetch time separately; never claim a static-to-CMS ratio for unlike publishing workflows.

**Review gate.** The operator reviews before merge.

- [ ] Save desktop and mobile screenshot evidence under `docs/marketing-evidence/M2/review/`.
- [ ] Record a 30 to 60 second video showing this PR's customer or editor interaction.
- [ ] Present screenshot and video evidence to the operator and record their review. Keep the PR merge-ready until the operator lands it.

**Merge.**

- [ ] Obtain an independent clean verdict at the exact head SHA and finish automated review triage.
- [ ] Rebase as required by the execution playbook and retain verdicts only when its patch-id rule applies.
- [ ] Hand the verified PR and dependency information to the operator. Do not merge or deploy.

## Improve navigation and deliver reliable quote requests (M3)

**Depends on.** M2.

**Files.**

- [ ] Edit marketing header, mobile navigation, homepage and practice section composition, and footer.
- [ ] Create marketing `/request-a-quote` and `/how-ordering-works` pages with seeded Sanity documents.
- [ ] Edit marketing contact and quote forms, server delivery routes, and focused behavior tests.
- [ ] Create a bounded sales-lead intake contract and persistence path in `packages/backend/convex` if using Convex for recoverable lead storage. Do not modify inventory or payment state.

**Build.**

- [ ] Use one concise marketing header and one theme control. Collapse duplicate care-setting and practice lists into one directory. Make Shop supplies primary and Request pricing secondary.
- [ ] Replace internal wording and unsupported dispatch promises. Replace the list-index-driven Best sellers selection with explicit curated references and update both the visible heading and ItemList structured data to Featured supplies. Require review of the stale expiry-title product before featuring it. Preserve the always-listed-in-stock rule without implying immediate dispatch.
- [ ] Hide empty product collections in published pages. Give editors actionable diagnostics. Make practice search scope honest or link to an explicitly filtered shop collection.
- [ ] Make navigation keyboard-complete with Escape dismissal and focus return, correct disclosure semantics, visible focus, and usable targets. Add accessible form status announcements and error focus.
- [ ] Provide quote requests with organization, reply details, product or practice context, quantities and units, and optional message. Validate on the server, bound payloads, add abuse protection, and store durable request IDs. Record a sales request without creating orders, reserving stock, or accepting price agreements.
- [ ] Use contact success copy only after durable persistence or provider acceptance. Distinguish recorded requests from delivered email. Preserve user input on failure and make retry safe without duplicate leads. Test email only against a controlled mailbox.
- [ ] Seed an ordering explainer consistent with payment-before-purchase and warehouse receiving. Remove dead Credit Application navigation unless an approved working destination exists. Require approved testimonials and partner marks.

**You see.**

- [ ] Customers can find supplies or request pricing quickly. Staff receive recoverable requests with the original context. The page never claims a message was sent when it was discarded.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Add regression checks for missing email configuration, provider rejection, retained form input, duplicate submit retry, quote context, and publishable section rules. Verify the public intake cannot mutate prices or order/payment state. Run affected app and backend checks.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7` at the PR head, with `reasoning_effort=xhigh` and `fastMode=false`, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Browse the existing mobile homepage, then the revised page; preserve shop and contact destinations while reducing repeated navigation. Save `docs/marketing-evidence/M3/lane-1.png`. Pass when essential journeys survive and duplicate directory blocks are removed.
- [ ] Lane 2. At 1280px, inspect the header and change theme; navigation stays coherent and only one theme control is exposed. Save `docs/marketing-evidence/M3/lane-2.png`. Pass when all links fit and one control changes the theme.
- [ ] Lane 3. At 390px, open the menu, traverse by keyboard, press Escape, and reopen; dismissal and focus return work. Save `docs/marketing-evidence/M3/lane-3.png`. Pass when the menu is operable without a pointer.
- [ ] Lane 4. Follow Request pricing from an urgent-care section; the form retains practice context without implying a binding negotiated price. Save `docs/marketing-evidence/M3/lane-4.png`. Pass when the form shows the correct request context.
- [ ] Lane 5. Submit a valid quote in a fixture environment; a durable request ID and exactly one staff record appear. Save `docs/marketing-evidence/M3/lane-5.png`. Pass when the request is recoverable without operational stock effects.
- [ ] Lane 6. Simulate missing email configuration or provider rejection; the response matches persistence status and never invents delivery. Save `docs/marketing-evidence/M3/lane-6.png`. Pass when status reflects recorded versus delivered state accurately.
- [ ] Lane 7. Simulate failed persistence; the form preserves all values and exposes an announced retryable error. Save `docs/marketing-evidence/M3/lane-7.png`. Pass when the input is retained and the error is accessible.
- [ ] Lane 8. Retry after an ambiguous response using the same request identity; the backend contains one lead. Save `docs/marketing-evidence/M3/lane-8.png`. Pass when exactly one request exists.
- [ ] Lane 9. Visit a practice with no product references, a homepage with an expired campaign, and a fixture with the legacy Convex merchandising sentence. Change catalog list order while retaining curated references. Inspect the visible section and its ItemList JSON-LD. Save `docs/marketing-evidence/M3/lane-9.png`. Pass when no internal text or stale offer appears, curated order is preserved independently of listIndex, and neither heading nor structured data falsely claims a sales ranking.
- [ ] Lane 10. Open how-ordering-works and every footer destination; payment, purchase, and shipping promises match the confirmed business workflow. Save `docs/marketing-evidence/M3/lane-10.png`. Pass when all advertised links work and no unpaid-shipping promise appears.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. Time from ready homepage to interactive primary actions, form acknowledgement latency, and long-task observations under matched baseline and head conditions.
- [ ] Probe. Run five interleaved baseline/head browser probes under the same production-build conditions. Save raw results, cache conditions, fixture IDs, and screenshots alongside the lane receipts. Use the benchmark-checklist skill to confirm the probe measures completed work.
- [ ] Baseline. Record baseline values first. Use trunk for M1 and the verified parent for dependent units, and record the original trunk result where equivalent behavior exists. No timing values were measured during this planning audit.
- [ ] Rule. Fail if median primary-action readiness worsens by more than 20% on equivalent pages. Give the new durable form path a 5-second acknowledgement budget in the controlled test environment; record upstream provider waits separately. Preserve input when that budget is exceeded.

**Review gate.** The operator reviews before merge.

- [ ] Save desktop and mobile screenshot evidence under `docs/marketing-evidence/M3/review/`.
- [ ] Record a 30 to 60 second video showing this PR's customer or editor interaction.
- [ ] Present screenshot and video evidence to the operator and record their review. Keep the PR merge-ready until the operator lands it.

**Merge.**

- [ ] Obtain an independent clean verdict at the exact head SHA and finish automated review triage.
- [ ] Rebase as required by the execution playbook and retain verdicts only when its patch-id rule applies.
- [ ] Hand the verified PR and dependency information to the operator. Do not merge or deploy.

## Prove public routing and retire duplicate marketing ownership (M4)

**Depends on.** M3.

**Files.**

- [ ] Edit `apps/marketing/next.config.ts`, shop `next.config.ts`, public-origin helpers, and deployment documentation.
- [ ] Edit shop layouts and remove migrated marketing routes, static loaders, copied marketing-only components, and obsolete content after route ownership is verified.
- [ ] Update both apps' metadata, sitemap and robots ownership, image routing, assets, redirects, and route manifest.
- [ ] Create a tested cutover and rollback runbook under `docs` with preview-origin evidence.

**Build.**

- [ ] Make marketing the public front door in a safe preview environment. Explicitly forward commerce, authentication, integration, sitemap-shard, and shop asset paths. Keep editorial catch-all routes from claiming shop paths.
- [ ] Read the installed multi-zone guide. Configure unique shop static assets, image optimizer, and required public assets. Use hard navigation across zones. Configure actual allowed Server Action origins without wildcarding trust.
- [ ] Preserve host-only cart cookies, Clerk proxy paths, existing webhook callback URLs, query parameters, deep links, and trailing-slash redirects. Exercise the composite domain rather than only each app's standalone origin.
- [ ] Serve one canonical marketing route set and the routed shop sitemap shards. Keep Studio, drafts, accounts, checkout, and noncanonical standalone deployments out of public indexing. Keep public canonical URLs on the configured domain.
- [ ] Remove duplicate shop marketing routes and loaders when their front-door ownership is proven. Avoid an indefinite fallback that makes two CMSs or two root pages authoritative. Shared packages may contain pure brand primitives only where both apps actually need them.
- [ ] Prepare a third Vercel project rooted at apps/marketing, explicit dev/preview/production origins, environment variable ownership, and a rollback procedure. Request real secrets through the secret tool during execution. Do not embed or invent credentials.
- [ ] Stop at the verified stack and cutover runbook. Perform production deploys and domain changes only after explicit user approval. After approved cutover, run the critical smoke journeys and restore the previous front door if they fail.

**You see.**

- [ ] One public domain serves the marketing app and existing shop routes. Customers retain cart and account state, editors publish independently, and WMS remains unaffected.

**Verify, unit.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Run the route-manifest smoke script through the composite preview origin, metadata/SEO checks, lint, typecheck, and targeted app tests. Verify there are no remaining marketing-only imports from shop entry points after deletion.

**Verify, live.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked. Ten lanes on `grok-4.7` at the PR head, with `reasoning_effort=xhigh` and `fastMode=false`, per the boot recipe.

- [ ] Lane 1. Regression lane against trunk. Run marketing-to-product-to-cart-to-checkout-start on baseline and composite head with the same fixture SKU; preserve cart and stop before real payment. Save `docs/marketing-evidence/M4/lane-1.png`. Pass when the customer reaches checkout-start without losing state or creating a real charge.
- [ ] Lane 2. Open all existing marketing URLs and both new landing URLs through the composite origin; the correct app and canonical URL respond. Save `docs/marketing-evidence/M4/lane-2.png`. Pass when all manifest editorial paths resolve to marketing.
- [ ] Lane 3. Open a product deep link, a category deep link, and search with query parameters; all route to the existing catalog. Save `docs/marketing-evidence/M4/lane-3.png`. Pass when catalog links and queries remain intact.
- [ ] Lane 4. Sign in with a test account through the composite origin and open account orders; identity survives zone navigation. Save `docs/marketing-evidence/M4/lane-4.png`. Pass when the test account remains authenticated.
- [ ] Lane 5. Add a fixture item in the shop, navigate to a practice page and back, then adjust cart quantity; the host-only cookie and server action remain valid. Save `docs/marketing-evidence/M4/lane-5.png`. Pass when quantity persists and the action origin is accepted.
- [ ] Lane 6. Load both zones' fonts, static chunks, public images, product images, icons, and Open Graph assets; no asset collision or optimizer routing failure occurs. Save `docs/marketing-evidence/M4/lane-6.png`. Pass when all asset classes load under their intended zone.
- [ ] Lane 7. Exercise a synthetic ShipStation webhook and checkout callback against safe test endpoints; each reaches its original integration handler. Save `docs/marketing-evidence/M4/lane-7.png`. Pass when synthetic requests reach the expected handler without real fulfillment.
- [ ] Lane 8. Fetch robots, root sitemap, commerce sitemap shards, policies, and metadata; canonical ownership is unique and private/editor paths are excluded. Save `docs/marketing-evidence/M4/lane-8.png`. Pass when each public URL has the intended canonical owner.
- [ ] Lane 9. Visit standalone deployment origins and attempt editor preview anonymously; indexing and draft access follow the configured policy. Save `docs/marketing-evidence/M4/lane-9.png`. Pass when drafts stay private and duplicate deployments are not advertised.
- [ ] Lane 10. Perform a rollback rehearsal in the preview environment; the previous front door and critical shop journeys work with preserved data. Save `docs/marketing-evidence/M4/lane-10.png`. Pass when rollback restores routing without modifying orders or inventory.

**Verify, perf.** Tests alone are not sufficient verification. A PR is verified only when its unit, live, and perf boxes are all checked.

- [ ] Metric. End-to-end homepage-to-product navigation, product LCP, and route response status at the composite origin against the current public topology.
- [ ] Probe. Run five interleaved baseline/head browser probes under the same production-build conditions. Save raw results, cache conditions, fixture IDs, and screenshots alongside the lane receipts. Use the benchmark-checklist skill to confirm the probe measures completed work.
- [ ] Baseline. Record baseline values first. Use trunk for M1 and the verified parent for dependent units, and record the original trunk result where equivalent behavior exists. No timing values were measured during this planning audit.
- [ ] Rule. Fail if matched median product LCP or homepage-to-product navigation time worsens by more than 20%. Record hard-navigation overhead explicitly. Fail any asset, auth, or route error regardless of timing. Use controlled preview fixtures rather than comparing a local server to production.

**Review gate.** The operator reviews before merge.

- [ ] Save desktop and mobile screenshot evidence under `docs/marketing-evidence/M4/review/`.
- [ ] Record a 30 to 60 second video showing this PR's customer or editor interaction.
- [ ] Present screenshot and video evidence to the operator and record their review. Keep the PR merge-ready until the operator lands it.

**Merge.**

- [ ] Obtain an independent clean verdict at the exact head SHA and finish automated review triage.
- [ ] Rebase as required by the execution playbook and retain verdicts only when its patch-id rule applies.
- [ ] Hand the verified PR and dependency information to the operator. Do not merge or deploy.

## Close the program

- [ ] Check each completed box against its actual evidence. Leave blocked or unverified boxes unchecked.
- [ ] Return the audit, route manifest, import manifest, exact verified SHAs, review media, and outstanding operational setup.
- [ ] Obtain deployment approval separately and follow the tested cutover/rollback runbook if approved.

## Appendix A. Prototype evidence

The audited source baseline is `d113f84f88ae42272bd5b47f1f0ee7b2991c58d5`. No prototype branch or implementation SHA was created. Existing desktop/mobile browser evidence is in [the audit](marketing-site-audit.md) and [the evidence directory](marketing-evidence).

The user settled the separate-marketing-app preference. Source inspection established that Turbo already discovers apps, while the root dev command explicitly filters applications. Browser inspection reproduced mobile Escape failure and customer-facing internal text. These are observations, not prototype performance measurements.

The empirical integration gates remain unproven. M1 proves standalone extraction. M2 must prove one real editor add/reorder/preview/publish loop before scaling content import. M4 must prove same-origin multi-zone routing with assets, Clerk, Server Actions, cookies, and webhooks. If either spike fails, record the failed premise and revise that unit before expanding it. Do not label a source-only design or an unprovisioned CMS as verified.

The UI recommendation preserves the current brand. During M3 build two lightweight header/hero arrangements if the final hierarchy remains uncertain, compare them at mobile and desktop widths, and retain the better tested option. Do not block route inventory on a speculative redesign.

## Appendix B. Alternatives rejected

Keeping marketing permanently inside apps/web was the earlier recommendation for minimal operational change. The user explicitly chose a new marketing app, so this plan follows that choice.

A separate shop subdomain reduces zone routing work but changes cookie and authentication boundaries and may move existing product URLs. Retain it as a fallback if M4 disproves the same-origin design. Do not switch without presenting that customer impact.

Copying all of apps/web into marketing carries cart, auth, payments, and operations dependencies into an editorial app. Extract the audited subset instead. Sanity does not replace Convex or become a second pricing authority.

An unrestricted HTML or arbitrary component builder allows editors to break layouts and render unreviewed code. Use approved section types, safe rich-text serializers, and bounded design variants.

## Appendix C. Risks

- M1 must preserve local changes and must not mistake a buildable empty app for a finished extraction.
- M2 uses the confirmed existing Total Health Supply Sanity project `ls1p5cep` in organization `ogvkETZdz`. The authenticated CLI and API report no datasets. Create a development dataset and verify editor permissions, visibility, preview credentials, and port 3002/preview origins before integration. The existing CLI login works; request only additional application secrets actually needed, through tooling rather than chat.
- M2 import touches an external dataset. Use development drafts first, record deterministic identities, and obtain approval before publishing unverified business claims or changing production content.
- M2 must prevent cached private prices, leaked preview tokens, arbitrary preview redirects, and unpublish/delete staleness.
- M3 lead persistence needs a chosen owner and retention/access policy. Prefer a bounded Convex sales-request record if it will feed WMS. Do not place customer submissions in publicly readable CMS documents.
- M3 should not promise automated WMS quote approval or tax functionality that has not been built. Staff approve negotiated agreements through the eventual WMS workflow.
- M4 zone boundaries can break Next assets, image optimization, Clerk, cart mutations, and webhooks even when individual apps work. The composite preview gate is mandatory.
- Current storefront labels may contain stale catalog data. Correct merchandising through its normal authority, not an unreviewed migration script.
- Browser control exists through T3 preview tools. The named cursor-team-kit control-ui skill and recording tool have not been established as available. Missing video or editor access leaves the corresponding gate incomplete.
- Performance budgets are proposed acceptance thresholds, not measured results or promises. Record workload, limiter, and baseline before acting on them.

## Appendix D. Links and reading list

- Read the [source and live audit](marketing-site-audit.md) before all units.
- Read [verified Vercel and Sanity configuration](marketing-deployment-discovery.md). Existing Vercel roots are `apps/web` and `apps/wms`; marketing still needs its own project. Existing hidden Sanity environment entries have not had their values inspected.
- Preserve the [WMS operating model](wms-operating-plan.md) as the commerce ownership constraint.
- Read installed `node_modules/next/dist/docs/01-app/02-guides/multi-zones.md` for M1 and M4.
- Read installed `node_modules/next/dist/docs/01-app/02-guides/draft-mode.md` for M2. Read the matching cache, revalidation, image, and Server Action origin references before wiring those APIs.
- Read [Sanity visual editing](https://www.sanity.io/docs/visual-editing) and [section drag and drop](https://www.sanity.io/docs/visual-editing/enabling-drag-and-drop) during M2, and verify installed SDK requirements at execution.
- Use `/home/ramses/.agents/skills/how/SKILL.md` before implementation, `architect/SKILL.md` for contested module designs, and `interrogate/SKILL.md` before shipping a contested design.
- Use `/home/ramses/.agents/skills/technical-writing/SKILL.md`, `typescript-best-practices/SKILL.md`, and `unslop/SKILL.md` for the respective artifacts.
- Keep the append-only trail at `.audit/marketing-migration.tsv` using `/home/ramses/.agents/skills/show-me-your-work/SKILL.md`.
- Validate this plan with `node /home/ramses/.agents/skills/poteto-mode/scripts/check-plan.mjs docs/marketing-migration-plan.md`.

