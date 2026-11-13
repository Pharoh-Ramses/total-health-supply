# Verify the real server draft-preview flow

The user wants Sanity visual editing for a separate marketing app while the shop, WMS, and Convex remain commerce authorities. The Studio browser is waiting for the user's login. Advance the independent server verification with real Sanity and HTTP requests, and report the UI limitation honestly.

Work yourself in `/home/ramses/.t3/worktrees/total-health-supply/t3-98834c9e`, branch `feat/marketing-m2`, head `24684d1` or its full equivalent. This existing checkout is shared intentionally. You are its sole code writer for this task; the root will not edit there while you work. Start no subagents and create no checkout. The dev server is already on port 3002. Do not use T3 Preview tools or touch the root's browser tab.

Read `/home/ramses/.agents/skills/poteto-mode/SKILL.md`, the global pstack rule, TypeScript guidance, relevant installed Next.js draft-mode docs, the existing draft routes and reader, and `/home/ramses/Code/total-health-supply/.audit/m2-implementation-contract.md`. The root has reviewed the importer and fixed a published-write defect. Its policy now rejects updates when the existing id is not the requested draft target. Keep that fix and its tests.

## Implement and run one focused integration check

Add a repeatable CLI verification script and an explicit package command using `sanity exec ... --with-user-token`. The normal marketing test command must not require a running server or external data. Use Bun 1.3.14 at `/tmp/bun-1.3.14/bin/bun`.

Only target project `ls1p5cep`, dataset `development`, and local app origin `http://localhost:3002`. Verify these before any write. The CLI token is for fixture setup only. The app uses its existing server-only Viewer token from ignored `.env.local`. Never copy the CLI credential into the app, Studio, browser, evidence, or stdout.

Use a separately named, labeled synthetic landing page such as `m2-draft-isolation-check`, with deterministic public and draft ids, `noIndex`, and clear fixture provenance. Its published hero and draft hero must have different harmless synthetic headings. Create-if-absent protects existing documents. If a fixture has been edited outside the expected shape, stop instead of replacing it.

Create an owned ephemeral preview capability document with the schema `sanity.previewUrlSecret` under a private draft id, a cryptographically random secret, and the appropriate `studioUrl` for the real SDK validator. Read installed `@sanity/preview-url-secret` source for the supported shape. Do not call `createPreviewSecret` directly: its finally block deletes expired secrets, which is outside this task. Create only your own capability record, and retain it. The SDK TTL will make it unusable later. Never print the capability URL, secret, cookies, API tokens, or complete HTTP headers.

Exercise actual app endpoints and Sanity writes, not in-memory substitutes:

1. Anonymous requests see only the published synthetic heading, with no draft marker.
2. Invalid or missing preview capability is rejected without issuing a draft cookie.
3. The valid capability enables preview and redirects only to the allowed fixture path. Capture cookies privately in memory.
4. A request with the resulting cookie renders the draft heading. Check draft cache headers and indexing behavior.
5. Change only the owned draft heading with an expected-revision guard, then fetch again with the same cookie. It must reflect the change while an anonymous request still shows the published heading. Make repeat runs safe, for example by toggling between two known fixture headings after validating provenance and revision.
6. Disable preview, verify cookie clearing, and confirm anonymous published output.
7. Check that HTML and same-origin JavaScript loaded by the page contain neither the Viewer token nor the CLI token. Use comparisons that never print the values. Record whether a leak check actually had a token available; do not claim a skipped check passed.

Keep logs sanitized. Assertion failures must name the failed stage or status, never display secrets, response headers, or full HTML. Do not dump dev server logs after sending a capability URL, because those logs may include its query string.

Do not import or upload business content, modify Convex, unpublish, delete documents, merge, deploy, change domains, send messages, or watch CI. No external changes beyond the owned labeled fixtures and preview capability. Leave an evidence note with fixture ids and public markers, exact commands, actual results, retained fixture scope, and remaining Studio gates. This verifies HTTP draft reads and server refresh. It does not prove Presentation mutation messages, click-to-edit, or section add/reorder/remove.

If the real app fails, reproduce and fix the smallest cause in the draft boundary, using installed Next.js and SDK contracts. Do not weaken secret validation, cookie protection, draft isolation, or token restrictions. Report a genuine SDK constraint instead of bypassing it.

Run focused checks, marketing typecheck/lint, and the real integration command. A framework route change also needs a production build. Commit and push a coherent unit to remote `github` on the existing branch. PR https://github.com/Pharoh-Ramses/total-health-supply/pull/38 targets `feat/marketing-m1`. Link it as your next call on takeover and after push, update the PR body if necessary, and stop after the handoff. Do not babysit or linger.

Briefly review the root's latest trail entries in `/home/ramses/Code/total-health-supply/.audit/marketing-migration.tsv` against the source and evidence you read. Flag unsupported claims; do not redo the earlier audit. The root's published-write regression is in the owner checkout's `scripts/verify-import-apply.ts`.

Your final line must be `PR <full URL>, head <SHA>, checks and reviews <state>`.
