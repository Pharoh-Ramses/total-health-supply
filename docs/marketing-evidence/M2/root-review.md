# M2 root review

Fixture cleanup could delete a published editor change when its provenance hash still matched the import snapshot. Cleanup now requires the create receipt's revision, rejects existing drafts, and guards deletion with a conditional patch in the same transaction. The CLI reads perspective `raw` so the draft check can see drafts.

The three automated review findings also received fixes. GROQ removes unresolved references before rendering. Promotion lookups strip visual editing metadata. Portable Text renders the HTTP links that the schema and importer accept.

## Verification

- The real GROQ evaluator reproduced null references before the query fix and passed after it. `scripts/verify-reference-resolution.ts` keeps that check.
- `bun run test` passes, including changed-revision and existing-draft cleanup refusal.
- `bun run typecheck` passes.
- `bun run lint` has no errors and retains the existing logo image warning.
- `bun run build` passes.
- `bun run fixture:apply` authenticates through the Sanity CLI and returns `skip` for the existing development fixture.
- A cleanup attempt with `stale-review-revision` returns `conflict`. The fixture remains published.

To create or retry the labeled fixture, run `bun run fixture:apply` from `apps/marketing`. Save the create receipt. Cleanup uses `bun run fixture:unpublish --expected-revision=<receipt-revision>` and refuses changed documents. Cleanup was not applied during this review.

## Remaining work

Sanity rejected the supplied Viewer token with HTTP 401 during a direct authenticated read. The rejected value was removed from the ignored local configuration. A valid server-only Viewer token and an authenticated Studio browser session are still needed. Draft refresh, editing, reordering, publish discovery, and unpublish behavior remain unverified. The content importer only plans changes. It does not yet upload assets or migrate business documents. These limits keep M2 incomplete.
