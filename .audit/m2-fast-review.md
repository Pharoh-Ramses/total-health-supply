# M2 fast review

FAIL. One apply-path defect. Draft enable and the server read boundary add none. The editor gate in `docs/marketing-evidence/M2/editor-gate.txt` stays unresolved. No production claim.

## Finding

`apps/marketing/scripts/apply-synthetic.ts:27-31` deletes the published synthetic page when `published.provenance.sourceHash` still equals the snapshot hash. `finishDocument` stores that hash from the import body (`apps/marketing/lib/cms/import-plan.ts:487-502`). An editor can change sections and leave the provenance field as written. The branch then calls `client.delete(synthetic.publishedId)` with no `_rev` and no `ifRevisionId`, and it never loads `drafts.<id>`. Provenance equality is the whole mutation guard.

`decideImportWrite` is not on that branch. A bun eval of `apps/marketing/lib/cms/import-decide.ts` at `73a443b967ad10be17c1060c459bb78d463f74e2` returned `skip` for published rev `rev-after-editor` and draft rev `draft-after-editor` when both still carried `snapshot-hash`, including when `expectedRevision` was `rev-after-editor`. Passing that same hash string as `expectedRevision` against a new snapshot returned `conflict` on `rev-after-editor`. A matching `_rev` returned `update`. Missing provenance returned `conflict`. The publish retry at `apply-synthetic.ts:34-59` creates only when the published id is absent. When it exists, the script logs skip or conflict and does not write. The revision guard is real in the decision function. The delete that runs for an existing document does not use it.

## Draft boundary

`app/api/draft-mode/enable/route.ts:13-30` returns 503 when `readTokenClient()` is absent and 401 when `validatePreviewUrl` fails. `draft.enable()` is at line 44, after the path check. `previewRedirectPath` (`lib/cms/preview-path.ts:5-24`) rejects protocol-relative URLs, absolute URLs, queries, and non-slugs before `redirect` at line 94. `lib/cms/readers.ts:1` is `server-only`. The Viewer token is `SANITY_API_READ_TOKEN` and is not referenced by the client Studio config. Published reads use perspective `published`, `useCdn: false`, and a 30 second `marketing-editorial` tag (`readers.ts:57-64`). Draft reads throw without the token, use perspective `drafts`, and set `cache: "no-store"` (`readers.ts:42-53`). `components/sanity/draft-visual-editing.tsx:9-14` types `refresh` as `VisualEditingProps["refresh"]` from `next-sanity/visual-editing`. Installed `@sanity/visual-editing` declares that callback as `(payload: HistoryRefresh) => false | Promise<void>`. The handler refreshes `manual` and `mutation` and receives no browser token. The recorded 503 `Draft preview is not configured.` is the missing token, which this pass treats as known.

## Outside this pass

Cursor Bugbot commented on unresolved GROQ references, stega promotion ids, and http portable-text links. Those files were not part of this review.
