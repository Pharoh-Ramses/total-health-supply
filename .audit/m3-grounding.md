# M3 grounding and continuation

The user wants a separate Sanity marketing app feeding the THS shop, with WMS/Convex retaining prices, inventory, negotiated agreements, orders, and payment authority. The user authorized implementation of the four-phase migration, direct Grok 4.7 Fast with xhigh reasoning for implementation, and CLI continuation because they are remote. Do not ask for Studio login again.

## M2 checkpoint

PR https://github.com/Pharoh-Ramses/total-health-supply/pull/38 is on `feat/marketing-m2`, head `9fcf45fc96fc296d59059ac779846cc8ea116155`, based on `feat/marketing-m1` / PR #37. Both remain unmerged and undeployed. M2 owner checkout is `/home/ramses/.t3/worktrees/total-health-supply/t3-98834c9e`. It is clean and must remain on that branch for review.

Twenty-three business drafts and nine images exist in Sanity `ls1p5cep`, public dataset `development`. The root matched all live draft revisions/hashes with `docs/marketing-evidence/M2/import-retry-live.json`. No business document is published. The validator reports exactly 37 `reference.not-published` markers; references are kept weak until native publication strengthens them. The dataset is not clean. Do not publish unverified business claims merely to clear the markers.

Real HTTP draft isolation passed on development and production servers. `verify:cli-lifecycle` passed twice using only labeled fixtures, official Actions, and anonymous HTTP requests. It covered hero editing, section add/reorder/remove, publication blocked by an unpublished reference, strengthening after target publication, sitemap/llms discovery, index retraction, and unpublish with a recoverable draft. See `docs/marketing-evidence/M2/cli-lifecycle.md` and `.json`. The root reviewed the checks and receipts. Browser click-to-edit, Presentation messages, drag-and-drop, media, and full performance gates remain deferred for review before cutover. Do not claim them green.

The old marketing production server is at `http://localhost:3002`, PID last seen 141252. It runs the M2 build from the M2 checkout. Do not dump its logs, which can contain preview-capability query strings. A new M3 server should use a separate port until deliberately switching ownership.

## Existing request flow

`apps/marketing/app/api/contact/route.ts` validates name/email/message with simple string checks, then calls SendGrid synchronously. Missing configuration correctly returns 503. Provider rejection returns 502; provider acceptance returns `{ok:true}`. There is no durable lead record, request identity, payload cap, or retry deduplication.

`components/contact/contact-form.tsx` renders from the code-owned form definition. It retains DOM input after fetch failure and clears it on success, but turns every non-2xx result into one generic error and labels provider acceptance as Message sent. Status is not announced or focused accessibly. It has no stable retry identity. Quote requests should share the intake contract with contact without becoming orders or binding price agreements.

The shared backend is `packages/backend/convex`. It has no quote/lead module and no `getUserIdentity` or staff auth helpers. Existing operational mutations are not an appropriate authorization precedent for new PII. WMS uses Next/Clerk `apps/wms/lib/require-wms-access.ts`, not a backend auth model. Keep lead reads private and do not introduce a public lead-list query. The backend already uses `convex-test`, Vitest, and edge-runtime tests. Package exports are currently only `./api` and `./dataModel`.

No cloud backend deployment, `convex dev` against a shared remote, real customer messaging, domain change, merge, or Vercel deployment is authorized. Local backend setup and in-process tests are reversible, but a local-only proof must not be reported as live cloud persistence. Prepare concrete source and verification before any later deployment approval.

## Existing navigation and merchandising

`components/site-header.tsx` combines a desktop header, shop search, theme toggle, cart link, and mobile menu. `mobile-nav.tsx` handles outside click but has no Escape dismissal or focus-return behavior. It adds sign-in/create-account links. M3 should simplify navigation around Shop supplies and Request pricing, with one care-setting directory and one theme control, while preserving shop/account hard navigation.

`lib/public-catalog.ts` reads the existing Convex `storefronts.featured`, `storefronts.stats`, and `promotions.listForStorefront` endpoints on the server. Highlight references are filtered later in `components/cms/marketing-document.tsx`. Audit explicit reference resolution and ordering rather than assuming the first 24 featured rows contain every curated reference. No new cloud function can be treated as already deployed. Empty collections should hide or offer a useful shop destination. Headings and structured data must say Featured supplies, never claim an unproved sales ranking.

Live public Convex URL is `https://cheerful-crow-480.convex.cloud/`. Read-only promotion inventory found enabled id `k179whg39bmgwvpvgftd0ee0zs8eqm4f` with internal merchandising copy in its description. No write ran. M1 added `lib/public-copy.ts` to suppress internal wording; M3 must prove the persisted row is handled, not just edit snapshots. Do not feature the stale expiry-title product without review. The full audit and M3 scope are in the main checkout's `docs/marketing-migration-plan.md` and `docs/marketing-site-audit.md`.

## M3 scope and design constraints

Create `/request-a-quote` and `/how-ordering-works` with Sanity editorial content where appropriate; form processing, navigation destinations, and operational promises stay in code. Quotes need organization, reply details, product/practice context, quantities/units, and optional message. Contact and quote intake must validate bounded payloads server-side, reject abuse, preserve values on failure, return a durable request id only after persistence, and deduplicate retries. Changing payload with the same idempotency key must not silently overwrite a prior request. Stored and email-delivered are distinct outcomes. No stock, order, price, invoice, or payment writes belong to intake.

The eventual order explainer must state that payment clears before procurement and shipping; missing products go from the vendor to our warehouse. The public catalog can list products as available without promising immediate dispatch. Existing credit-application navigation needs a real approved destination or removal. Quotes, partners, and business policies are not automatically approved for publication.

Before code, sketch the intake shape and boundaries. Use the architect skill and two short, structurally distinct candidates on the configured architect runners, Sol and direct Grok fast. Both should read the relevant source and produce one small caller-first contract, domain shape, module map, failure semantics, and validation plan. Keep each sketch bounded and concise, with no implementation or service writes. Avoid another broad CMS design exercise. A minimal server-to-server Convex HTTP action with internal mutations is one possible boundary; an authenticated SDK-backed intake is another. Judge privacy, retry safety, staff recoverability, failure honesty, and implementation size. Do not inherit the old unauthenticated operational mutation pattern for PII.

Global pstack rule is `/home/ramses/.cursor/rules/pstack-models.mdc`. Grok implementation and verification use provider `grok`, model `grok-4.7-build-fast`, `reasoningEffort:xhigh`. Sol judgment/design uses `gpt-6.1-sol`; panel entries use xhigh. Cursor provider is disabled. Do not switch providers silently. T3 capabilities were already checked in this thread. Async delegate completion wakes the root; follow its `next`, never poll tasks or wait loops.

## Workspace continuation

The root will move THIS thread with `t3_worktree_handoff` to branch `feat/marketing-m3` based on the exact M2 head, with setup skipped. This leaves the user's main checkout and M2 review checkout untouched. The new worktree needs a frozen Bun 1.3.14 install. The new root may delegate implementation with shared isolation once it is the correct base and one writer owns it, or use tool-created worktrees. Do not create child checkouts in the shell or task prompts.

Required local Viewer config can be copied privately from the M2 checkout's ignored `apps/marketing/.env.local` into the new ignored file if needed. Never print tokens or copy broad CLI credentials into apps. Existing public catalog reads may use the public Convex URL above; new intake must not send writes to that shared deployment before its backend change is explicitly deployed. Keep fixture requests and email testing local or in a controlled mailbox.

PR #39 does not exist yet; do not assume a number. Create a ready M3 PR against `feat/marketing-m2` after implementation. The GitHub source is `Pharoh-Ramses/total-health-supply`; remote `github` points there and Origin is an inbound mirror. Link every created/taken-over/pushed PR with the T3 link tool as the next call. No merge or deploy. The root decision trail is `/home/ramses/Code/total-health-supply/.audit/marketing-migration.tsv`. Main plan/audit docs remain at that main checkout and are untracked authored artifacts; preserve unrelated `packages/backend/package.json`, `.agents/`, and `packages/backend/verification/` there.
