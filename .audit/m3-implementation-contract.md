# M3 selected implementation contract

## Decision

Use candidate B, authenticated Convex HTTP intake, corrected by `m3-design-judgment.md`. The independent Grok judge scored B 8 and A 7; the root agrees with the boundary choice. Adopt A's atomic scheduling, ambiguous-response semantics, four-second outbound deadline, and retry/body binding. Do not use A's public mutation transport, admin credentials, lease/backoff framework, or duplicate intake path. A public SDK signature exposes its argument shape, not the credential value itself; the chosen HTTP boundary keeps authentication in headers and persistence private.

Boundary Discipline places validation/auth at Next and Convex HTTP ingress. Laziness Protocol keeps one normalizer, one internal persistence owner, and one browser submission path. The authoritative source candidates are `/home/ramses/Code/total-health-supply/.audit/m3-design-sol.md` and `m3-design-grok.md`; the judgment and root assessment sit beside them. Do not repeat design exploration.

## Workspace and scope

Implement in `/home/ramses/.t3/worktrees/total-health-supply/feat-marketing-m3`, branch `feat/marketing-m3`, starting at exact M2 head `9fcf45fc96fc296d59059ac779846cc8ea116155`. Dependencies are installed with Bun 1.3.14 frozen lockfile; the checkout is clean. You are its sole code writer. The root will independently review afterward. Start no subagents, change no checkout, and preserve the user's main checkout and the M2 review checkout.

Read `/home/ramses/Code/total-health-supply/.audit/m3-grounding.md`, the M3 section of the main checkout's `docs/marketing-migration-plan.md`, `/home/ramses/.agents/skills/poteto-mode/SKILL.md`, TypeScript guidance, relevant installed Next.js guides, and React review guidance before finalizing multiple TSX changes. The user chose CLI continuation; never ask for Studio login again. Browser-only gates stay honestly deferred when not exercised.

## Intake shape and boundary

- One browser POST `/api/intake` serves contact and quote. Delete the old email-only `/api/contact` route after migrating all marketing callers and checks. Do not modify the shop's separate contact flow.
- `convex/intakePayload.ts` owns the shared pure validator/normalizer, exported through a narrow `@ths/backend/intake` package entry. Derive types from one authoritative contract. Browser code must not import environment credentials or server modules. Normalize deterministically for retry comparison; browser identity can compare canonical strings without Node crypto.
- Contact requires name, email, and message, with optional bounded phone/subject. Quote requires organization, reply details, 1–12 product lines, quantity/unit, optional message, and bounded optional product/practice context. Preserve query context from the originating practice or product. The context is untrusted request text, never a binding price or catalog authority. Reject unknown commerce fields.
- Use candidate B's bounded field sizes and 8192-byte streamed body limit, with email allowed up to the normal 254-character maximum. Quantities must be positive finite canonical decimals at most 1000000 with at most four decimal places. Reject invalid values rather than silently truncating.
- The Next route checks exact configured Origin, content type, body size, and empty honeypot. A trusted network identifier becomes an HMAC bucket; never store a raw address or trust arbitrary forwarded headers without explicit infrastructure configuration. Local test behavior must be explicit. Keep rate keys server-generated, outside client-controlled canonical fields.
- Next sends only to a dedicated server-only intake site URL, with a server-only bearer and a four-second deadline. Never fall back to the public catalog deployment. Missing URL/key or undeployed route fails honestly; transport loss is unconfirmed and preserves identity.
- `convex/http.ts` checks bearer before DB access, parses the body, and calls internal functions. `convex/intake.ts` owns `accept`, notification, and private reads. No public Convex query/mutation exposes customer data or accepts unauthenticated intake. Use no admin deploy key for the app.

## Persistence, notification, and recovery

The internal mutation queries `by_attempt` and inserts only if absent, relying on OCC for concurrent writers. A matching normalized body replays the same receipt and current notice. Same key with different body conflicts without modification. Do not assume a Convex index is a uniqueness constraint. Replays consume no quota. Insert and `scheduler.runAfter` must commit in the same mutation. Only a new record schedules mail.

Apply the eight-new-requests/hour network-bucket cap from the selected contract. Also bound total storage with an explicit operational capacity constant; default 100000 records is acceptable. This is a safety capacity, not a retention/compliance claim. Do not add automatic deletion of customer data. Keep bucket growth bounded where practical and test limits with small fixtures/counter seeds rather than filling the database. This capacity addition corrects the sketch's otherwise unbounded total storage; it does not require a new design round or user checkpoint.

Notice states distinguish pending, unconfigured, sending, provider-accepted, rejected, and unknown. Missing mail configuration still records the request as unconfigured. An atomic pending-to-sending claim allows only one send attempt. Explicit provider non-success is rejected; timeout/network loss is unknown. Never automatically resend an ambiguous attempt. A process crash can leave sending unconfirmed; do not present that as delivered or safely retryable. Provider acceptance is not delivery. Avoid a lease/backoff service in this unit.

Acknowledgement follows persistence and does not wait on mail. Recorded/replay returns opaque receipt id and the current notice, including later states. Invalid/conflict/limited/unavailable/unconfirmed are distinct results with sensible HTTP statuses. Neither stored nor provider-accepted means a negotiated agreement or order exists. Preserve input and the same retry id after failure or ambiguity. Rotate identity only when normalized content changes. Announce outcomes and focus errors accessibly.

Private recovery uses existing WMS `requireWmsAccess()` before a server-only authenticated read. A bounded recent list omits email/message; full detail is by a single receipt after staff authorization. Never cache PII publicly. A minimal WMS server page/reader is acceptable if needed to make recovery concrete. Do not rewrite global backend auth. Keep all writes confined to new intake/quota data, with tests proving commerce is untouched.

## Remaining M3 product work

Implement `/request-a-quote` and `/how-ordering-works`, with Sanity editorial definitions/seeds where appropriate and code-owned form behavior. Seed only new development drafts through guarded create-if-absent operations; do not overwrite or publish the existing 23 business drafts, testimonials, partners, or policies. The ordering explanation follows the user-confirmed workflow: payment before procurement/shipping; missing goods arrive at our warehouse. No dispatch guarantee from an always-listed catalog.

Simplify marketing navigation around Shop supplies and Request pricing. Keep one care-setting directory and one theme control, preserve cross-app hard navigation and useful shop search, remove dead Credit Application links, and make mobile dismissal keyboard complete with Escape and focus return. Preserve the brand rather than redesigning the entire site.

Use Featured supplies in visible and structured-data labels. Preserve explicit curated order independently of catalog listIndex. Hide empty published collections or offer a useful shop alternative; give editors helpful diagnostics. Suppress internal merchandising copy from the live promotion row already recorded in M2. Do not feature stale expiry-title products without review. Do not pretend a new backend catalog query is deployed; use existing public reads or record the deployment dependency and hide unavailable references gracefully.

## Verification and operational boundaries

Run backend `convex-test` tests for auth rejection with zero writes, both intake variants, canonical replay/conflict, concurrent accepts, quota/capacity, atomic scheduling, provider acceptance/rejection/unknown, replay after accepted without resending, protected recovery, and unchanged commerce. Test Next boundaries for missing config, lost response, payload caps, origin/honeypot, no direct SendGrid call, and retained input/identity. Exercise UI keyboard behavior through a real DOM/browser if available; report skipped browser/media gates plainly.

Use `/home/ramses/Code/total-health-supply/.audit/m3-local-feasibility.md`. Local codegen does not deploy. A separate anonymous local Convex backend in this worktree is authorized for a real loopback HTTP/persistence test, using only fixture data and no real email. Clear inherited deployment selectors, verify the local target before pushing, and stop if the CLI tries to choose or write a shared/cloud project. Do not run ordinary convex dev against the shared configuration. Never load real mail credentials for tests. Local fixture bearer configuration may be created privately; production credentials remain a later deployment dependency.

Do not deploy to Convex cloud or Vercel, merge, change domains, send real messages, create organization-wide keys, force-push, or expose secrets. The existing public catalog URL `https://cheerful-crow-480.convex.cloud/` is read-only. Private Viewer config may be copied silently from the M2 ignored env file if needed. Use a separate local app port, such as 3003, preserving the M2 server on 3002.

Use Bun 1.3.14. Run relevant marketing/backend tests, typecheck/lint, and production build, then inspect the diff and apply the React checklist. Commit coherent verified units and open one ready M3 PR against `feat/marketing-m2` on `Pharoh-Ramses/total-health-supply`, remote `github`; Origin is an inbound mirror. Do not assume a PR number. Link any created or pushed PR as the next tool call. Write exact multiline PR text through a body file when using gh.

Keep evidence under `docs/marketing-evidence/M3/`, including the design synthesis, exact check commands/results, local-versus-cloud distinction, configuration/deployment dependencies, and remaining visual/performance gates. Return promptly after implementation, checks, push, and ready PR. No watchers, babysitting, or lingering. If scope must be split, preserve a coherent committed unit and explain exactly what remains. Final line: `PR <full URL>, head <SHA>, checks and reviews <state>`.
