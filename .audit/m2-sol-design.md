# M2 design for editable THS marketing pages

## Problem

THS needs a standalone marketing app where editors can compose approved sections without changing shop, WMS, or Convex ownership.
This is a design sketch only. All proposed files, APIs, credentials, and verification remain unimplemented.
Grounding uses M1 `08bff31bef17dc10f6a36e45459ceca0615db87d` at `/home/ramses/.t3/worktrees/total-health-supply/t3-3486c7ef`.
M1 has static home and practice loaders, HTML policies, fixed component order, hardcoded navigation, and `dynamicParams = false` in `app/[slug]/page.tsx`.
The supplied Sanity state is project `ls1p5cep`, public dataset `development`, and an existing CLI login. No production dataset is configured.
This supersedes the plan's older no-datasets note. Credentials and editor permissions remain untested.
Installed Next 16.2.9 guides read include `draft-mode.md`, `environment-variables.md`, and the draftMode, fetch, revalidateTag, revalidatePath, and dynamicParams references.
Throughput checkpoint is not applicable to this design-only exercise. All signatures below are schematic.

## Usage (caller's view)

```tsx
import { readPage, readPublishedSite, parseMarketingPath } from "@/lib/cms";
import { PageSections } from "@/components/sections";
const page = await readPage({ path: parseMarketingPath(`/${slug}`) });
if (!page) notFound();
return <PageSections page={page} />;
const site = await readPublishedSite();
return <SiteHeader navigation={site.navigation} />;
// sitemap.ts uses the same site's indexablePages, not a second route list.
const plan = await planContentImport({ source: m1Snapshot, target: developmentTarget });
await writeImportManifest({ plan, destination: manifestPath });
```

An editor creates a landing page, composes approved sections, previews in Presentation, and publishes without a frontend deployment.
Product links navigate to shop through M1's origin-aware helpers. `readPage` decides draft mode on the server, never from a caller query parameter.

## Shape

Sanity schemas own storage shapes. Generate document and named GROQ result types with Sanity TypeGen after SDK selection.
Parse external query results at the CMS boundary into the derived page view. Do not maintain a second handwritten content model.

| Document | Fields and constraints |
| --- | --- |
| `siteSettings` | Singleton `siteSettings`. Brand name, logo image, contact details, default SEO, announcement, structured header/footer links, ordered practice page references, and social links. Canonical origins stay in environment configuration. |
| `homePage` | Singleton `homePage`, fixed path `/`, title, SEO, ordered `sections[]`, and import provenance. |
| `practicePage` | Canonical page ID, title, immutable slug, directory label/icon/order, SEO, ordered `sections[]`, and import provenance. |
| `landingPage` | Canonical page ID, title, immutable slug, SEO, ordered `sections[]`, and import provenance. No code allowlist for new pages. |
| `policyPage` | Canonical page ID, title, immutable slug, SEO, effective date, ordered hero/rich-text sections, and policy conversion provenance. Preserve the three existing policy URLs. |
| `testimonial` | Stable ID, quote, author, role, organization, approval state, evidence reference, approved content digest, and provenance. |
| `partner` | Stable ID, name, logo with alt text, safe external URL, approval state, permission/evidence reference, approved content digest, and provenance. |

SEO contains title, description, optional social image, and `noIndex`. Canonical paths are derived.
Approval is `pending` or `approved`. Publication requires evidence and a matching content digest. Changes reset approval.
Evidence references identify restricted external records; confidential evidence stays outside Sanity. Anonymous resolution requires publication and valid approval.
Links are discriminated page references, shop destinations, external HTTPS URLs, or bounded mail/telephone links. No executable URLs or arbitrary HTML.
Images use Sanity references with alt, crop, and hotspot. Every section and repeatable item has a stable `_key`; sections discriminate on `_type`.
Use bounded layout variants and section counts. Require exactly one hero, first in the array. Only that hero renders H1.

| Section `_type` | Editor-controlled payload |
| --- | --- |
| `hero` | Eyebrow, heading, summary, image, primary/secondary links, and optional promotion identity. |
| `practiceDirectory` | Heading and ordered practice references, or all published practices ordered by directory fields. |
| `benefits` | Bounded benefit/audience/stat variants with keyed items. Stats use approved copy or public catalog-count selectors. |
| `imageText` | Heading, safe Portable Text, image, alignment, and optional link. |
| `orderingSteps` | Heading and ordered title/copy/link steps. Copy must match the approved operating model. |
| `promotionReference` | Heading, Convex promotion identities, and optional approved public-copy digest/evidence. No copied prices or discount rules. |
| `productCollection` | Heading and either explicit product identities or an approved public category/featured selector. |
| `workflowKit` | Heading and kit entries with title, description, and product identities. A kit is editorial grouping with shop links. |
| `testimonials` | Heading and references to reusable testimonial records. No inline quote copies. |
| `partners` | Heading and references to reusable partner records. No inline logo or endorsement copies. |
| `faq` | Heading and keyed question/answer items. Answers use a restricted Portable Text subset. |
| `quoteCTA` | Heading, copy, label, and approved page/contact destination. M2 does not add quote persistence. |
| `richText` | Heading and safe Portable Text blocks, lists, links, and images. No scripts, raw HTML, or arbitrary embeds. |

### Key signatures and rendering

```ts
type PageDocument = HomePage | PracticePage | LandingPage | PolicyPage;
type Section = NonNullable<PageDocument["sections"]>[number];
type ProductIdentity = { storefront: "ths"; skuId: Id<"skus"> };
type PromotionIdentity = { storefront: "ths"; promotionId: Id<"promotions"> };
declare function readPage(input: { path: MarketingPath }): Promise<PageView | null>;
declare function readPublishedSite(): Promise<PublishedSite>;
declare function parseMarketingPath(input: unknown): MarketingPath;
declare function resolvePublicReferences(input: { products: readonly ProductIdentity[]; promotions: readonly PromotionIdentity[] }): Promise<PublicReferences>;
declare function validatePagePath(input: { path: unknown; documentId: string; documentType: PageDocument["_type"] }): Promise<PathValidation>;
declare function enablePreview(request: Request): Promise<Response>;
declare function revalidatePublishedContent(request: Request): Promise<Response>;
declare function planContentImport(input: ImportInput): Promise<ImportPlan>;
declare function applyContentImport(input: { plan: ImportPlan; target: DevelopmentWriteTarget }): Promise<ImportReceipt>;
```

Use the generated `_type` union for a mapped `satisfies` renderer registry. Missing/extra keys fail compilation.
Dispatch with discriminant narrowing and a `never` exhaustiveness check, without casts. Unknown types fail boundary validation.
Invalid published documents fail clearly; preview shows validation errors. Adapt M1 components to section payloads.
DOM IDs combine page identity, section `_key`, and child `_key`. Repeat sections remain accessible after reorder.
Preview-only source coordinates retain document ID and `sections[_key==...]` paths for click-to-edit and Presentation section operations.
Type System Discipline chooses schema-derived unions. Model the Domain chooses embedded sections.
Boundary Discipline concentrates validation, token use, and public projection inside readers.
The readers hide perspective, transport, validation, references, and discovery. Callers select paths and display results.

### Module map

| Module within `apps/marketing`, except Convex | Ownership |
| --- | --- |
| `sanity.config.ts`, `sanity.cli.ts`, `sanity/schemaTypes/**` | Studio schemas, singleton restrictions, page creation, path validation, and Presentation configuration. |
| `sanity/generated/**` | Generated schema and named-query types. CI checks generation drift. |
| `lib/cms/index.ts`, `readers.ts`, `queries.ts`, `config.ts` | Server-only public entry, typed queries, boundary parsing, explicit environment validation, and separate published/draft clients. |
| `lib/cms/paths.ts`, `sections.ts` | Shared pure path/section rules usable by Studio and import scripts. No server token imports. |
| `lib/cms/preview.ts`, `revalidation.ts` | Preview capability validation, cookie lifecycle, safe redirects, and authenticated invalidation. |
| `components/sections/**` | Exhaustive renderer registry and approved components. Only the visual-editing bridge needs preview client code. |
| `app/page.tsx`, `app/[slug]/page.tsx`, `app/layout.tsx` | One home/page reader, dynamic page lookup, metadata, and server-provided navigation. Preserve `/contact`. |
| `app/studio/[[...tool]]/page.tsx`, `app/api/draft/**`, `app/api/revalidate/route.ts` | Embedded Studio and thin enable/disable/webhook handlers. |
| `lib/public-catalog.ts`, `lib/links.ts`, `lib/seo/**` | Public commerce projection consumer, existing shop navigation policy, and SEO derived from the same page data. |
| `scripts/import-content.ts`, `scripts/check-import-manifest.ts` | Deterministic planning, explicit development-only application, receipts, and reconciliation. |
| `packages/backend/convex/marketing.ts` | Proposed read-only THS public product/promotion projections. No pricing, inventory, order, or fulfillment mutations. |

Retire static editorial loaders, hardcoded practice navigation/footer lists, `HOME_FAQS`, and HTML policy rendering after approved import reconciliation.
Remove `dynamicParams = false`; static generation cannot decide which pages exist. Keep M1 boundary checks and `/contact`.
Marketing gains no Clerk integration, cart actions, or operational write authority.

### Published and draft data paths

Anonymous request uses explicit `published` perspective, no Sanity API token, and no editing metadata.
Cache only published editorial queries with dataset-scoped tags and a short proposed 30-second revalidation interval. Disable the Sanity CDN for origin invalidation consistency.
Use one editorial tag for pages, settings, and reusable records. A verified webhook calls `revalidateTag(tag, { expire: 0 })`.
Invalidate affected routes, sitemap, and layout consumers on publish, edit, unpublish, and delete, including previous paths. Retries are harmless.
Webhook signature validation uses the raw body and a server-only secret. Reject missing configuration, bad signatures, wrong project/dataset, and malformed events.
Derive invalidation targets from verified events. Unpublished/deleted pages become 404 and leave the published index.
Draft requests use `await draftMode()`, explicit `drafts` perspective, a read-only server token, `useCdn: false`, and uncached origin reads.
Draft responses and handlers use private/no-store and noindex, including preview metadata. No public draft endpoint or shared cache.
Authenticated Studio users obtain a short-lived Presentation preview capability. The server validates it with the supported Sanity helper before enabling the cookie.
The browser may carry that expiring capability and draft cookie. Read/write API tokens and a static application preview secret never enter Studio config or browser bundles.
Fail closed if the read token, validator, or allowed preview origin is missing. Missing secrets never authorize missing request values.
Resolve the target document first. Redirect only to its canonical marketing path on the configured origin.
Reject external/protocol-relative URLs, backslashes, malformed or encoded separators, control characters, reserved paths, and unknown documents. Never echo a raw `redirect` parameter.
Provide a no-store disable handler and a non-prefetched exit link. Scope preview origins/CORS to explicit localhost:3002 and approved preview hosts.
Presentation refreshes must trigger server draft reads. Prove tokenless browser refresh and source maps in the first slice.
Public configuration contains only project/dataset/API-version identifiers and the existing marketing/shop origins. Public variables are frozen into builds.
Keep `SANITY_READ_TOKEN` and `SANITY_REVALIDATE_SECRET` server-only. Studio uses each editor's Sanity login, not application credentials.
Validate mandatory CMS configuration explicitly. Require `development` for this milestone, pin an API version during SDK setup, and never default to a nonexistent production dataset.
CLI authentication authorizes an eventual importer; it does not establish an application read token, webhook, CORS, or working preview.

### Commerce, discovery, and import boundaries

Store deployment-qualified THS Convex identities in Sanity. Resolve current public values before returning `PageView` to rendering and metadata.
M1's `getListingsByIds` path calls `wholesaleForListing` in `packages/backend/convex/lib/catalog.ts`. Its existing DTO cannot enter marketing shared caches.
The new Convex query explicitly projects identity, title, slug, public image, advertised/compare-at price, public availability, and public catalog counts.
Its own return validator excludes wholesale/client prices, costs, and stock counts. Derive types from it and recheck at the marketing boundary.
Resolve promotions only when enabled, in date, linked to an eligible public listing where applicable, and approved for public copy.
Existing promotion rows expose descriptions. Suppress descriptions unless an approved digest matches the current Convex copy; a keyword blacklist is insufficient approval.
Initially leave commerce reads uncached and pages request-rendered via `await draftMode()`. Remove M1's hour-long page revalidation.
Missing, archived, unavailable, or unapproved references disappear with a useful shop alternative. Recheck availability/pricing in shop before any transaction.
One published-page index drives routing, directory links, metadata paths, and sitemap. Settings supply navigation order/references.
Omit unpublished navigation targets. Sitemap includes only published indexable canonical pages with document modification times. Exclude Studio, drafts, and noncanonical origins.
The visible FAQ sections and FAQ JSON-LD consume the exact same normalized resolved questions/answers. Flatten only visible answers and escape JSON-LD safely.
Normalize slugs to a single lowercase ASCII kebab-case segment. Reject empty, ambiguous encodings, separators, dot segments, query/hash text, and asset-like names.
Reserve products/categories/search/cart/checkout/account/sign-in/sign-up/manage; all API, Studio, `_next`, `_clerk`, image/static paths, contact, robots, sitemaps, manifests, icons, and metadata endpoints.
Derive system reservations from route ownership and the asset manifest. Share the same validator between Studio, importer, preview, and request lookup.
Query uniqueness across practice/landing/policy documents and both draft/published IDs, excluding only the same logical document.
Allocate `page.<sha256(canonicalPath)>` IDs across those page types before editing. Lock slugs in M2 so concurrent creates share an identity instead of claiming two IDs.
Use create-if-absent and reject mismatched types. Imported pages share the allocator; draft IDs are `drafts.<canonicalId>`. Singleton IDs are fixed.
Sanity validation is not a database constraint. External malformed/duplicate writes fail closed in route discovery and trigger a diagnostic, never arbitrary first-match routing.
Import defaults to dry-run. Its manifest records source identity/hash, target ID, section keys, field transformations, asset checksums/IDs, Convex identities, approval state, and issues.
Use source identities for testimonial/partner IDs and source-block identities for section/item keys, never random IDs or array positions.
Hash asset bytes, reuse content-addressed Sanity assets by checksum, and retain alt/crop metadata. Explicitly allow source hosts and verify rights before uploading.
Dry-run reports unresolved assets without upload. Apply verifies hashes, writes dependencies before pages, and records resumable receipts.
Use create-if-absent. Source/editor changes become conflicts. Planned updates require expected revisions; never replace drafts blindly.
Record every policy block's source offset/hash and output Portable Text key, including links, lists, omissions, and unsupported HTML requiring review.
Inventory static promotions and persisted Convex promotion identities separately during execution. The seed description contains internal merchandising text; a static import cannot repair persisted rows.
Import testimonials, partner claims, stale promotions, unsupported catalog references, and questionable claims into drafts pending evidence. Keep affected parent pages draft until cleaned and reviewed.
Local fixtures may publish clearly labeled safe test-only content. Public development assets/published documents must contain no confidential evidence or customer information.
Make Operations Idempotent chooses deterministic identities, content-addressed assets, and conflict-aware retries instead of destructive replacement.

## Synthesis decision

Choose embedded discriminated section arrays in each typed page document. Keep only approved testimonials/partners reusable and commerce identities external.
This direct comparison ran without agents or independent review. Borrow central approval/invalidation from normalized sections; keep composition page-local.
Foundational Thinking chooses the page/section contract before import expansion and makes the preview loop the first implementation gate.

## Alternatives considered

Normalized `section` documents plus page references hide shared-copy updates but expose cross-document publication, dangling references, and multi-page editing effects.
They expose a larger graph and separate page-instance keys. Embedded arrays hide those behind one publish boundary.

## Open questions and risks

Which installed Sanity/next-sanity versions prove authenticated Presentation, click-to-edit, section operations, and server-only-token refresh with Next 16.2.9?
Which claims and partner permissions have evidence, and who approves public promotion copy? Keep unresolved content draft or suppressed.
Can the selected SDK's asset upload/retry and webhook deletion payloads satisfy deterministic reconciliation and immediate removal? These remain test gates.
Still unrun are slug/race checks, schema/renderer coverage, repeated-section IDs/H1, draft leakage, forged preview/redirect/webhook cases, import twice/crash recovery, and unavailable-reference behavior.
M2's ten live lanes, lint/typecheck/tests, import reconciliation, desktop/mobile evidence, editor video, and independent head review remain required during implementation.
Performance gates remain unmeasured. Prove publish visibility within 60 seconds and matched published-page median LCP within 20% of M1 under the plan's controlled probes.

## Tradeoffs accepted

- We accept duplicated ordinary section copy in exchange for page-local editing and publication.
- We accept locked M2 slugs in exchange for deterministic creation and bounded collision handling. Renames require a later controlled move/redirect design.
- We accept coarse editorial invalidation and uncached commerce reads in exchange for clear deletion behavior and public-data isolation.
- We accept a required public Convex query addition in exchange for excluding private prices before transport and caching.

## Next implementation step

Build one safe fixture `landingPage` with hero, benefits, and FAQ, then prove editor add/reorder/remove, click-to-edit, isolated preview, publish, sitemap discovery, and unpublish before importing business content.
