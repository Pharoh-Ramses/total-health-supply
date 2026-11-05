# M2 Sanity visual editing

Marketing users edit, add, and reorder approved sections in Sanity. The shop (`apps/web`), warehouse (`apps/wms`), and Convex stay the commerce authorities. This note records the selected contract and the checks run in this checkout. It contains no credentials.

## Selected shape

Candidate A is the base, with these judgment corrections:

- One published index drives navigation, the practice directory, the sitemap, and slug discovery. `siteSettings` does not hold an ordered practice list.
- No approval-digest workflow and no slug lock. Reserved and unique slugs, stable document ids, and create-if-absent revision conflicts stay.
- Questionable quotes, partners, priced promotions, and catalog cards without a stable Convex id stay drafts or are omitted.
- Published editorial fetches use perspective `published`, no read token, `useCdn: false`, and Next fetch cache of 30 seconds tagged `marketing-editorial`. Draft fetches use perspective `drafts`, no CDN, `cache: "no-store"`, and a server-only Viewer token. There is no `use cache` and no Cache Components switch.
- App API tokens are not passed as `browserToken` and are not written into Studio config. Studio signs the editor in. Enable validates the Presentation preview URL, then redirects only to a local document path.

Documents are `homePage`, `practicePage`, `landingPage`, `policyPage`, and `siteSettings`, plus reusable `testimonial` and `partner`. Sections are embedded objects with stable `_key`. Types come from `sanity schemas extract` and `sanity typegen generate`. One renderer switches on every section and fails closed on an unknown type.

`/contact` processing stays in code. Commerce header links stay in code. Static homepage, practice, and policy modules remain import snapshots. Routes do not load them when Sanity is empty or fails.

## Draft refresh API

Installed `next-sanity@13.4.0` does not offer authenticated tokenless Live Content API updates. `node_modules/next-sanity/dist/VisualEditing.js` refreshes `source: "manual"` with `router.refresh()` and a one-second promise. For `source: "mutation"` the default handler logs that a custom `refresh` prop is required and returns `false`. The public `refresh` prop on `<VisualEditing>` from `next-sanity/visual-editing` is the supported tokenless path in this install. The marketing client handles both `manual` and `mutation` that way. The browser holds the Next draft cookie. The server re-fetches with `SANITY_API_READ_TOKEN`.

The mutation payload is still typed `DeprecatedHistoryRefreshMutation`. If a future Studio stops sending it and requires Live Content API loaders, tokenless updates would stop. The installed SDK does not block the corpus on that future change. The official `defineLive` sample that passes the read token as `browserToken` is not used.

## Import

`scripts/import-content.ts` defaults to dry-run and writes `import-dryrun.json`. The authenticated apply command is `bun run import:apply`. It was not run against the development dataset in this checkout. See [importer.md](./importer.md).

Dry-run counts: testimonial 6, partner 3, siteSettings 1, homePage 1, practicePage 9, policyPage 3, landingPage 1. Only the synthetic landing page `m2-editor-preview` is marked publishable. It is `noIndex` and its FAQ states that it is a labeled development fixture, not a Total Health Supply offer. Business documents stay drafts in the plan. Nothing from that plan was written.

Policy HTML becomes Portable Text. Privacy is 46 blocks and credit terms are 31 blocks, with no unsupported tags. Fulfillment is 40 blocks and records one omission: `a-without-safe-href`. Policies are not published.

`NEXT_PUBLIC_CONVEX_URL` was unset, so the persisted promo inventory was not reachable. Product and promo cards resolve only through existing public Convex reads. No Convex function was added and the cloud backend was not pushed. Live catalog counts are omitted when Convex is unavailable.

## Commands

Bun 1.3.14 at `/tmp/bun-1.3.14/bin/bun`.

- `cd apps/marketing && bun run typegen` extracted the schema and generated types (2 queries, 41 schema types).
- `bun x tsx scripts/verify-cms.ts`, `verify-public-boundaries.ts`, and `verify-contact-delivery.ts` passed.
- `bun run lint` passed with the existing `brand-logo-mark.tsx` image warning.
- `bun run build` passed. `/` and `/contact` and `/sitemap.xml` are static at 30 seconds. Studio, slug pages, draft routes, revalidate, and `llms.txt` are dynamic.
- `bun x tsx scripts/import-content.ts` wrote the dry-run manifest and did not apply it.
- Dev server: `cd apps/marketing && bun run dev` on port 3002. Port 3003 was left to the root review server.

## Proven on port 3002

Anonymous fetches against the empty marketing dataset: `/` and unpublished slugs 404, `/contact` 200 with its form and shop link, sitemap lists contact and omits practice and shop product URLs, robots disallows shop prefixes plus `/studio` and `/api/draft-mode`, `llms.txt` keeps contact and the shop search URL. See `route-proof.txt`.

The Studio route mounts NextStudio, sends `noindex`, and does not render the shop header. A browser session reached the Sanity login screen (`Choose login provider`). That is the editor login gate. It is not an editing session.

## Editor slice status after root review

The server-only Viewer token is now configured locally. The supplied tokens returned `projectUserNotFoundError`; the logged-in CLI created a Viewer token for project `ls1p5cep`, and a read with perspective `drafts` succeeded. Studio reached the login screen. Add, reorder, remove, click-to-edit, and Presentation mutation messages remain unverified. The HTTP draft-preview check is recorded in [http-draft-preview.md](./http-draft-preview.md).

The earlier HTTP 403 was caused by running the fixture script outside the authenticated CLI context. It did not prove that the logged-in user lacked write permission. The root created the labeled fixture through the authenticated CLI. `bun run fixture:apply` now invokes `sanity exec` with `--with-user-token`, and a repeat returned `skip`. The CLI credential is not copied into the app. No business claim was published.

Fixture cleanup requires the revision from the create receipt and refuses an existing draft or changed published revision. Its query uses perspective `raw` so drafts are visible. The conditional patch and deletion share one transaction. The root tested refusal with a stale revision and left the fixture published. See [root-review.md](./root-review.md).

The anonymous app check exposed private-path IDs in the import plan. Published document IDs now use hyphens. The corrected fixture returns 200 without authentication, stays `noindex`, and is absent from the sitemap. The old private fixture remains under `m2-editor-preview-private-legacy`. No document was deleted.

The corpus importer can apply drafts through the authenticated CLI. The resumed development import, its retry, and the schema validation report are in [importer.md](./importer.md). Browser click-to-edit, Presentation mutation messages, and drag-and-drop remain unverified.
