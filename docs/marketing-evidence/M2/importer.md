# M2 content importer

Marketing editors can receive the existing homepage, nine practice pages, three policies, global details, quotes, and partners as Sanity drafts. The shop, WMS, and Convex keep commerce authority. This file records the importer commands, the local checks, and the gates that are still open. It contains no credentials.

## Commands

Run these from `apps/marketing` with Bun 1.3.14 at `/tmp/bun-1.3.14/bin/bun`.

Dry-run is the default. It writes `docs/marketing-evidence/M2/import-dryrun.json` and does not upload assets or write documents.

```
bun run import:content
```

Authenticated apply uses the Sanity CLI user token. The script does not read an app token. Standalone `getCliClient` outside `sanity exec --with-user-token` has no login token and exits before any upload.

```
bun run import:apply
```

That script is `sanity exec scripts/import-content.ts --with-user-token -- --apply`. It targets project `ls1p5cep`, dataset `development`. The receipt is printed to stdout. A conflict exits 2.

A changed draft is updated only when the expected revision is its current revision:

```
bun run import:apply --expect=drafts.<publishedId>=<revision>
```

Repeat `--expect` once for each draft. The document id comes from the conflict receipt. Bun forwards the flag to the script. A revision that does not match writes nothing for that document. A conflict with a published document requires an editor-created draft before import can update it. Supplying the published revision never authorizes a published write.

## Apply behavior

The apply command plans the same corpus as the dry-run, then resolves local images and writes drafts.

- Local practice JPEGs upload only when no `sanity.imageAsset` already has that SHA-1. A retry reuses the stored asset. If the upload response is lost after the asset is stored, the following lookup reuses it.
- Each resolved practice image becomes the hero image: `_type: "image"`, an asset reference, and alt text. Crop and hotspot are included only when the source provides a complete set of finite numbers. This corpus has alt text and no crop or hotspot, so those fields are omitted.
- The homepage trust image is a remote URL. The manifest records it as `skip-remote`. It is not copied into the home document.
- Business documents are created with `createIfNotExists` at their draft ids. The same provenance hash skips. A different hash conflicts unless `--expect` names that draft's current revision. The authorized write is a patch guarded by `ifRevisionID`. Published documents are never patched by this draft-first command.
- The labeled fixture `m2-editor-preview` stays on `bun run fixture:apply`. The corpus apply does not write it.
- The client uses perspective `raw` and `useCdn: false`. Published ids contain no periods. Draft ids keep the `drafts.` prefix.
- Quotes, partners, the priced announcement, and business pages stay drafts. Promotion cards and snapshot product ids are omitted. Apply does not call Convex.
- An authorized update sets the planned fields and leaves unknown top-level editor fields in place.
- The stored provenance hash for a practice page includes the resolved asset id. It will not match that page's hash in the dry-run manifest. A retry of apply hashes the same asset id and skips.

## Local results

`bun run import:content` rewrote the dry-run manifest and did not apply it. Counts remain testimonial 6, partner 3, siteSettings 1, homePage 1, practicePage 9, policyPage 3, landingPage 1. Nine local images are `reuse-or-upload`, each with a hero target and alt text. The remote homepage image is `skip-remote`. Document source hashes are unchanged from the previous dry-run because image references are added only after an asset id exists.

`bun x tsx scripts/verify-import-apply.ts` drives the real planner and `decideImportWrite` through an in-memory document store and asset client. It does not contact Sanity or Convex. The run passed these cases:

- A second apply uploads no more assets and skips documents whose provenance hash matches.
- Stopping after three document writes, then running apply again, leaves one document per id and does not upload the nine images again.
- An editor draft and a changed published document conflict, and their fields stay as seeded.
- A stale `--expect` revision conflicts. A matching draft revision patches the planned fields, keeps an unknown editor field, and sends the expected revision as `ifRevisionID`.
- A matching published revision still conflicts and leaves the published title unchanged. This regression failed before the root review fix with action `update`, then passed with action `conflict`.
- A revision mismatch reported by the store at write time conflicts and leaves the document unchanged.
- A create that loses the race to different content conflicts and keeps the other document.
- When two upload results exist for one SHA-1, the document references the asset id stored for that hash.
- The urgent-care hero receives the asset reference, alt text, crop, and hotspot supplied to the planner.
- A missing image file is recorded as `missing-bytes`. The practice draft is still created without that image.

`bun run test`, `bun run typecheck`, and `bun run lint` passed. Lint still reports the existing `brand-logo-mark.tsx` image warning. `bun run build` passed. `/` and `/contact` and `/sitemap.xml` stay static at 30 seconds. Studio, slug pages, draft routes, revalidate, and `llms.txt` stay dynamic.

## Remaining gates

This turn did not run `bun run import:apply`. No business document was created, no business asset was uploaded, and nothing was published, unpublished, or deleted in Sanity. The local tests do not prove a live import or an editor session.

Studio sign-in, add, reorder, remove, click-to-edit, and authenticated draft refresh are still open. Convex was not deployed, and no marketing query was added. M1's full ten-lane, performance, screenshot, and authenticated-cart gates remain open.
