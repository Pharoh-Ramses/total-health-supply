# M3 recoverable intake

Marketing contact and pricing requests are stored before anyone is told they were recorded. The shop and the warehouse keep commerce authority. This note records the selected contract and the checks run in this checkout. It contains no credentials.

## Selected shape

Candidate A scored 7 and candidate B scored 8. The implementation follows B: the browser posts one Next route, and only that route calls a bearer-protected Convex HTTP action. A's atomic scheduling is included. `accept` inserts the request and schedules `notify` in the same mutation. A thrown or timed-out send becomes `unknown` and is not retried. A matching attempt replays the stored receipt and the current notice. A different body for the same attempt conflicts and does not patch the row.

The Next handler uses a 4 second deadline. A lost response or a closed port is `504 unconfirmed`, and the browser keeps the same attempt id until the normalized content changes. Email is bounded at 254 characters. The operational capacity constant is 100000 new requests, with 8 new requests an hour for each rate-key bucket and at most 10000 buckets. Those caps are safety limits, not a retention policy. Customer rows are not deleted automatically. Tests use small fixture limits inside the HTTP action when `INTAKE_LIMIT_FIXTURE=1`. Client-supplied limit fields are ignored.

The rate key is an HMAC-SHA256 of a trusted network id, keyed by the intake bearer. The raw address is not stored. Forwarded headers are ignored unless `INTAKE_TRUST_PROXY=1`. A missing trusted network id fails closed with 503. The site URL must be `https://*.convex.site` or localhost. `*.convex.cloud`, including the shared catalog deployment, is rejected.

Mail runs only inside the Convex `notify` action. HTTP 202 is `accepted`. Any other completed status is `rejected`. A missing provider key after the claim is `unknown`. The acknowledgement does not wait for mail, and the page does not say "Message sent". Provider acceptance is not delivery. A stored request is not an order, a reservation, or an agreed price.

## What changed

- `POST /api/intake` replaces the marketing contact route. The shop contact route is unchanged.
- `packages/backend/convex/intakePayload.ts` is the only normalizer, exported as `@ths/backend/intake`.
- Convex tables `intakeRequests`, `intakeBuckets`, and `intakeQuota` are written only by internal functions. The HTTP action checks the bearer before any database call.
- WMS `/intake` lists at most 20 headers without email or message, behind the existing `requireWmsAccess()` check. The receipt page loads one id.
- Code routes `/request-a-quote` and `/how-ordering-works` own those public paths. The header has one Care settings directory. The footer no longer lists practices or a Credit Application. Ranking headings render as "Featured supplies". Curated product ids keep their requested order through the existing `storefronts.getListingsByIds` query. Titles that look like unreviewed expiry dates stay hidden.

The two new Sanity landing documents are unpublished drafts. Their slugs are not reserved, so Studio can store them. The Next routes still win over `[slug]`. A published CMS page at those paths would stay behind the code route.

## Local and cloud

Convex tests ran in-process with `convex-test`. That is not proof against the shared deployment. `bunx convex codegen` was not run: the CLI selects the deployment named in the backend env file, which is the shared catalog project. `convex/_generated/api.d.ts` was updated locally so the internal `intake` module is part of the generated map. Table types follow `schema.ts` through `DataModelFromSchemaDefinition`. No function was deployed and no intake row was written to `cheerful-crow-480`.

Sanity project `ls1p5cep`, dataset `development`, received two `createIfNotExists` drafts:

- `drafts.page-6d43dc0d50d4f5f379831118f95ff4fa5734ff5e683a4fd8c3359e05cf6e0b0e`
- `drafts.page-0c218182330597051f2f6769a61f6db957f377bcc32b27a10d2980f9539aeed6`

A second apply returned `created: []`. No existing business draft was patched or published. The dry-run plan is `seed-dryrun.json`.

## Commands

Bun 1.3.14. From this worktree:

- `cd packages/backend && bun run test` passed: domain checks, woo transform, intake boundary, and 36 Vitest tests including 12 intake tests.
- `cd packages/backend && bun run lint` passed after `types: ["node"]` was added. The same `process.env` pattern already used by ShipStation was otherwise untyped.
- `cd apps/marketing && bun run test` passed: public boundaries, intake, CMS, reference resolution, and import apply.
- `cd apps/marketing && bunx tsc --noEmit` passed.
- `cd apps/marketing && bun run build` passed. `/api/intake`, `/request-a-quote`, and `/how-ordering-works` are present. `/api/contact` is gone.
- `cd apps/wms && bunx tsc --noEmit`, `bun run test`, and `bun run build` passed. `/intake` and `/intake/[receiptId]` are dynamic.
- `cd apps/marketing && bunx sanity exec scripts/seed-m3-pages.ts --with-user-token -- --apply` created the two drafts, then created nothing on the repeat.

## Root response validation review

The browser previously accepted `{outcome: "recorded"}` without a receipt and could clear the form. A regression check failed against that implementation. Both HTTP response boundaries now use `parseIntakeAck`, which requires a nonempty receipt id and a known notice state for recorded or replay responses. Malformed responses return `unconfirmed` and retain the attempt identity. Four malformed-response cases pass for both the browser adapter and the Next handler. Marketing tests and typecheck, backend tests and typecheck, and `git diff --check` passed after the fix. This does not establish local backend persistence or browser interaction.

## Not run

Browser keyboard lanes, screenshots, and media or performance probes were not run. This checkout has no jsdom, happy-dom, or Playwright dependency, and the preview browser was not opened for self-checks. `scripts/route-smoke.ts` now posts `/api/intake` and expects 403 or 503 without origin configuration. It was not executed against a live server. The M2 server on port 3002 was left alone. Marketing for this branch is port 3003.

Staff cannot read live requests until `INTAKE_SITE_URL`, `INTAKE_BEARER`, and `INTAKE_ALLOWED_ORIGINS` are set on the marketing server, the Convex HTTP routes are deployed to a dedicated `*.convex.site` deployment, and the WMS server has the same bearer and site URL. SendGrid credentials belong on that Convex deployment only. No customer email was sent. No domain, Vercel project, or cloud Convex deployment was changed.
