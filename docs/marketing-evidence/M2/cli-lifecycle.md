# CLI section and publication lifecycle

Anonymous readers of the marketing app can see a labeled development page only after the official publish action, and only until that page is unpublished. Editors keep a recoverable draft. Shop, WMS, and Convex data were not changed.

## Boundary

Project `ls1p5cep`, dataset `development`, origin `http://localhost:3002`. The existing production server on port 3002 was used. No browser session, deployment, webhook, or business publication was used.

Command, from `apps/marketing`:

```
/tmp/bun-1.3.14/bin/bun run verify:cli-lifecycle
```

That runs `sanity exec scripts/verify-cli-lifecycle.ts --with-user-token`. The command is not part of `bun run test`. It passed twice. This receipt is the second pass, which started from the retained fixtures of the first pass. The published-id set ended unchanged because the target was unpublished only for the block proof and then published again.

## Slug validation

The live CLI client called the schema helper `uniqueSlugMessage`.

- `contact` and `Studio`: Use one lowercase kebab-case segment that is not reserved.
- `urgent-care-solutions`: Another page already uses that address.
- `m2-editor-preview`: Another page already uses that address.
- `m2-cli-lifecycle-unused`: true

No invalid document was created.

## Section edits

Stored reads after each mutation:

- baseline-main `drafts.page-499a7f0539f21395097525a744e392e28683bd4ac9052ac9d06343241d3035ff` rev `1tk6J7MImmXVkYKAfZhoel`: Synthetic CLI lifecycle base heading | Synthetic CLI lifecycle stable section | Synthetic CLI lifecycle reference (weak).
- baseline-target `drafts.page-33611314406866203a9e3d3dcd966f2e73b14a9b557efd3f15c6a289349798ae` rev `1tk6J7MImmXVkYKAfZhp5Y`: Synthetic CLI lifecycle target heading (absent).
- edit-hero `drafts.page-499a7f0539f21395097525a744e392e28683bd4ac9052ac9d06343241d3035ff` rev `1tk6J7MImmXVkYKAfZhpP2`: Synthetic CLI lifecycle edited heading | Synthetic CLI lifecycle stable section | Synthetic CLI lifecycle reference (weak).
- add-section `drafts.page-499a7f0539f21395097525a744e392e28683bd4ac9052ac9d06343241d3035ff` rev `Weiss0T6IziVTCaiuP7KHc`: Synthetic CLI lifecycle edited heading | Synthetic CLI lifecycle stable section | Synthetic CLI lifecycle reference | Synthetic CLI lifecycle added section (weak).
- reorder `drafts.page-499a7f0539f21395097525a744e392e28683bd4ac9052ac9d06343241d3035ff` rev `QCUAteQjtFGCH4SAG1U9ry`: Synthetic CLI lifecycle edited heading | Synthetic CLI lifecycle reference | Synthetic CLI lifecycle added section | Synthetic CLI lifecycle stable section (weak).
- remove-section `drafts.page-499a7f0539f21395097525a744e392e28683bd4ac9052ac9d06343241d3035ff` rev `1tk6J7MImmXVkYKAfZhpiW`: Synthetic CLI lifecycle edited heading | Synthetic CLI lifecycle reference | Synthetic CLI lifecycle stable section (weak).
- published-main `page-499a7f0539f21395097525a744e392e28683bd4ac9052ac9d06343241d3035ff` rev `QCUAteQjtFGCH4SAG1UAGn`: Synthetic CLI lifecycle edited heading | Synthetic CLI lifecycle reference | Synthetic CLI lifecycle stable section (strong).
- recovered-draft `drafts.page-499a7f0539f21395097525a744e392e28683bd4ac9052ac9d06343241d3035ff` rev `1tk6J7MImmXVkYKAfZi1eu`: Synthetic CLI lifecycle edited heading | Synthetic CLI lifecycle reference | Synthetic CLI lifecycle stable section (strong).

The hero key stayed first. The added benefits section was removed. Anonymous requests returned 404 and did not contain the edited or added headings.

Publishing the main draft while the target was unpublished failed with status 409. Types: mutationError, documentReferenceDoesNotExistError. The stored main published id remained absent.

The published reference was `_ref` page-33611314406866203a9e3d3dcd966f2e73b14a9b557efd3f15c6a289349798ae, `_weak` undefined, strengthen type absent.

## Public visibility

Configured editorial fetch TTL is 30 seconds (`publishedRevalidateSeconds` in `editorialFetch`). The visibility gate is 60000 ms. Each clock starts when the sync Sanity read returns and stops at the first matching anonymous sample. The page responses carried `Cache-Control: private, no-cache, no-store`, so a shared HTTP cache or hosted CDN is not what these times measure. There is no `x-nextjs-cache` value on the page. The sitemap route can still report `x-nextjs-cache: HIT` while its body changes, because the editorial query inside it expires separately.

The pre-edit read fills the page fetch cache with a 404. Publish visibility is then the remainder of that 30 second lifetime, not a cold miss. Later index, retract, and unpublish samples start from a cache filled at the end of the previous poll, so those waits sit on the 30 second lifetime. The 2 second poll interval can add a little. No webhook calls `revalidateTag`. This is one local production-server run. It is not an LCP or site-speed result. Every transition finished inside the 60 second gate, with no network errors, so the TTL stays 30 seconds.

- draft-hidden-before-edit: 19 ms, 1 attempt, 0 network errors. Clock start 2026-11-05T19:45:48.189Z. First page status 404, matching page status 404. Page cache `private, no-cache, no-store, max-age=0, must-revalidate`, x-nextjs-cache `none`. Sitemap cache `public, max-age=0, must-revalidate`, x-nextjs-cache `STALE`.
- published-noindex: 24392 ms, 13 attempts, 0 network errors. Clock start 2026-11-05T19:45:56.354Z. First page status 404, matching page status 200. Page cache `private, no-cache, no-store, max-age=0, must-revalidate`, x-nextjs-cache `none`. Sitemap cache `public, max-age=0, must-revalidate`, x-nextjs-cache `HIT`.
- published-indexed: 30427 ms, 16 attempts, 0 network errors. Clock start 2026-11-05T19:46:22.127Z. First page status 200, matching page status 200. Page cache `private, no-cache, no-store, max-age=0, must-revalidate`, x-nextjs-cache `none`. Sitemap cache `public, max-age=0, must-revalidate`, x-nextjs-cache `HIT`.
- index-retracted: 30415 ms, 16 attempts, 0 network errors. Clock start 2026-11-05T19:46:53.671Z. First page status 200, matching page status 200. Page cache `private, no-cache, no-store, max-age=0, must-revalidate`, x-nextjs-cache `none`. Sitemap cache `public, max-age=0, must-revalidate`, x-nextjs-cache `HIT`.
- unpublished: 30420 ms, 16 attempts, 0 network errors. Clock start 2026-11-05T19:47:25.391Z. First page status 200, matching page status 404. Page cache `private, no-cache, no-store, max-age=0, must-revalidate`, x-nextjs-cache `none`. Sitemap cache `public, max-age=0, must-revalidate`, x-nextjs-cache `HIT`.

The indexed window showed the final heading and the section order hero, reference, stable. Sitemap and `/llms.txt` listed the main slug and omitted the target. The main `noIndex` flag was then set back to true before unpublish.

## Retained fixtures

Main draft `drafts.page-499a7f0539f21395097525a744e392e28683bd4ac9052ac9d06343241d3035ff` remains, with noindex true and keys 46ec2847a974, e44b2977e7b0, 667b57586f97. Published main `page-499a7f0539f21395097525a744e392e28683bd4ac9052ac9d06343241d3035ff` is absent.

Target published `page-33611314406866203a9e3d3dcd966f2e73b14a9b557efd3f15c6a289349798ae` remains noindex. Its draft is absent because publish removed it. The recovered main draft keeps the strengthened reference copied from the published document. Unpublishing the target would require editing that reference, so the labeled noindex target stays published.

The 23 business draft revisions and source hashes still match `import-retry-live.json`. The nine practice image assets and the existing labeled fixtures, including the preview secret, kept their revisions. No business id was published.

## Browser gates

- Studio click-to-edit was not exercised.
- Presentation mutation messages were not exercised.
- Drag-and-drop reorder was not exercised.
- Visual Editing overlays were not exercised.

CLI results do not prove those Studio interactions.
