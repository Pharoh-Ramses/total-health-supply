# Marketing page design judgment

Editors add, reorder, preview, and publish page-owned sections. Shop, WMS, and Convex keep prices, inventory, carts, and checkout. Candidate A is the base. Three corrections keep that base small enough to implement. No further audit was run.

## Scores

Candidate A is `.audit/m2-sol-design.md`. Candidate B is `.audit/m2-grok-design.md`. Each score is 0, 1, or 2.

- Page-owned add, reorder, preview, and publish. A scores 2. B scores 1.
- Token, draft, and public-cache isolation. A scores 2. B scores 1.
- Import retries that preserve editor changes and resume without duplicates. A scores 2. B scores 1.
- Small coherent ownership, index, type, and renderer structure that fits M1. A scores 1. B scores 2.

A totals 7. B totals 5.

## Why A is the base

Both candidates store an ordered section array on the page document. Foundational thinking and model the domain treat that page as the unit of edit, preview, and publish. Testimonials and partners stay separate documents. Product and promotion sections store Convex ids. That shared shape needs no graft.

A scores 2 on editing because the page array, stable `_key`, and Presentation field path cover Studio add, reorder, and publish. Draft Mode starts from the supported Presentation check, and the redirect target is the document path. B scores 1 because the same array covers add and reorder, while preview is a static `SANITY_PREVIEW_SECRET` redirect. B leaves Presentation drag and drop unresolved.

A scores 2 on isolation. Published reads use perspective `published` and no API token. Draft reads use perspective `drafts`, `useCdn: false`, a server read token, and private responses. The installed guide's custom fetch union is `published`, `drafts`, or `raw` in `.audit/sanity-nextjs-current.md`. A asks for a 30-second published lifetime and leaves commerce reads uncached. B scores 1. The token stays server-only, and the draft branch runs before the cache helper. That helper is `use cache` plus `cacheTag`. Next 16.2.9 documents both as Cache Components APIs, and the marketing app has no `cacheComponents` flag. B also selects perspective `previewDrafts`, enables the Sanity CDN, and can store public product cards in that page cache.

A scores 2 on import. Ids are deterministic, assets are addressed by checksum, and a retry uses create-if-absent. A changed draft conflicts and stays. Make operations idempotent wants that end state, because an editor may have written since the crash. B scores 1. Stable ids and checksums avoid duplicate documents. `createOrReplace` still replaces those ids, so a retry deletes editor changes.

A scores 1 on structure. The generated section union, one reader boundary, and one renderer fit M1. Approval states, content digests, evidence references, a slug lock, and a second navigation list on `siteSettings` do not. B scores 2. `loadPage`, `parsePage`, and `renderPage` are a short path, and one published index feeds nav, the sitemap, and the directory. The handwritten page union repeats the schema, so it is not a graft.

## Corrections

1. Cut the approval workflow and the slug lock. Laziness protocol keeps a reserved-slug check, one slug for one page, deterministic ids, and conflict-aware create-if-absent. Unresolved testimonials, partner claims, and internal promotion text stay unpublished drafts. M1 `publicPromotionCopy` remains the public-copy check. Publishing a page stays a Studio publish.

2. Keep one published index. Minimize reader load and redesign from first principles take B's index rule and drop A's ordered practice references on `siteSettings`. `siteSettings` holds the announcement and the default title. Nav, the sitemap, and the directory read the same published pages.

3. Cache only published editorial fetches for 30 seconds, with fetch tags and `revalidateTag`. Do not add `use cache`. M1 sets `export const revalidate = 3600` in `apps/marketing/app/page.tsx`, and this migration replaces that hour. Draft responses stay uncached. Boundary discipline projects public catalog fields in one read-only Convex query before any app cache. That query must not be deployed. `catalogItemValidator` in `packages/backend/convex/lib/catalog.ts` still returns `wholesalePrice`, `onHand`, `reserved`, and `available`.

## Rejected

B's `createOrReplace`, perspective `previewDrafts`, Sanity CDN on tagged reads, static preview secret, and `use cache` stay out. The guide sample passes `SANITY_API_READ_TOKEN` as `browserToken` to `defineLive`. That sample is not the implementation. App tokens stay server-only.

## Open empirical gate

Attack the premise. Nothing in either design, and no token or live preview from the designers, shows that an authenticated browser can refresh drafts with no app token. The first implementation slice must prove that refresh through the supported Presentation or Visual Editing API, including click-to-edit on an embedded section. If the SDK cannot do it without a browser token, report that constraint and stop. Do not invent a fallback.

## Evidence

M1 is `08bff31bef17dc10f6a36e45459ceca0615db87d` in worktree `t3-3486c7ef`. Marketing depends on Next 16.2.9. `dynamicParams = false` is still in `apps/marketing/app/[slug]/page.tsx`. This judgment wrote no dataset and ran no preview.
