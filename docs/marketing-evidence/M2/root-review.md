# M2 root review

Fixture cleanup could delete a published editor change when its provenance hash still matched the import snapshot. Cleanup now requires the create receipt's revision, rejects existing drafts, and guards deletion with a conditional patch in the same transaction. The CLI reads perspective `raw` so the draft check can see drafts.

The three automated review findings also received fixes. GROQ removes unresolved references before rendering. Promotion lookups strip visual editing metadata. Portable Text renders the HTTP links that the schema and importer accept.

The completed importer received a further root review. Its expected-revision option could patch a published document during a draft-first apply. A new regression reproduced that write, and the policy now allows an update only when the existing document is the requested draft target. Matching published revisions still conflict. Draft updates retain their revision guard and preserve unrelated editor fields. See [importer.md](./importer.md).

The anonymous app check then exposed another import defect. Published IDs used periods, which put documents in private Sanity paths. The fixture returned 404 without authentication. IDs now use hyphens, while draft IDs keep the required `drafts.` prefix. This follows [Sanity's ID access rules](https://www.sanity.io/docs/content-lake/ids). The old private fixture was retained under a legacy slug with a revision-guarded patch. The corrected labeled fixture is publicly readable.

## Verification

- The real GROQ evaluator reproduced null references before the query fix and passed after it. `scripts/verify-reference-resolution.ts` keeps that check.
- `bun run test` passes, including changed-revision and existing-draft cleanup refusal.
- `bun run typecheck` passes.
- `bun run lint` has no errors and retains the existing logo image warning.
- `bun run build` passes.
- `bun run fixture:apply` authenticates through the Sanity CLI and returns `skip` for the existing development fixture.
- A cleanup attempt with `stale-review-revision` returns `conflict`. The fixture remains published.
- The new root-path ID regression failed before the ID fix and passes after it. The dry-run manifest was regenerated with the corrected IDs and references.
- `bun run verify:fixture` passes against the running app. The fixture returns 200 anonymously, renders its labeled FAQ, has `noindex`, and stays outside the sitemap. Draft enable without a capability sets no cookie.

To create or retry the labeled fixture, run `bun run fixture:apply` from `apps/marketing`. Save the create receipt. Cleanup uses `bun run fixture:unpublish --expected-revision=<receipt-revision>` and refuses changed documents. Cleanup was not applied during this review.

## Remaining work

Sanity rejected the supplied tokens with HTTP 401. Inspecting the detailed response established `projectUserNotFoundError` for project `ls1p5cep`, rather than a token formatting problem. The logged-in CLI created a project token with Viewer access. An authenticated read with perspective `drafts` succeeded, and the value is stored only in the ignored local environment. No credential value appears in this evidence or source.

The remote user chose CLI continuation. The live import now contains 23 business drafts and nine image assets, with zero published business documents. A second apply skipped all 23 drafts and reused the assets. The root independently queried their live revisions and provenance hashes and matched all 23 against the retry receipt. See [importer.md](./importer.md).

Schema validation reports 37 `reference.not-published` markers and no other marker code. The dataset is not clean; these references require content approval and publication before the referring business pages can publish. CLI section editing and publication checks remain open. Presentation mutation messages, click-to-edit, and drag-and-drop are deferred browser gates. These limits keep M2 incomplete.

The real HTTP preview check now passes on both the development server and `next start`. Production draft responses are private and no-store. A guarded draft change appears on the next authenticated request while anonymous requests retain published content. HTML and the page's production scripts contain neither the Viewer token nor the CLI token. This verifies server draft refresh; Presentation mutation refresh and editor interactions still require the Studio session. Details are in [http-draft-preview.md](./http-draft-preview.md).
