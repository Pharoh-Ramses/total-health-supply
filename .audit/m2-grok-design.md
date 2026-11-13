# M2 page building

Single-runner sketch for `apps/marketing` on M1 `08bff31bef17dc10f6a36e45459ceca0615db87d`. This session did not call Sanity, enable Draft Mode, or write a dataset. Project `ls1p5cep` has a public `development` dataset and no production dataset. That is a task fact, not a token check.

## Problem

Editors need to change copy, reorder approved sections, preview a draft, and publish without a frontend deploy. Anonymous visitors see published editorial copy and public Convex catalog fields. Shop, WMS, and Convex keep prices, inventory, carts, and checkout. M1 still loads the homepage, nine practice pages, and three policies from TypeScript defaults. Nav, the sitemap, and FAQ JSON-LD copy those defaults. The hard choice is where a section lives. A reusable section document shares one edit across every page that points at it. An embedded section keeps the edit, the Presentation path, and the cache tag on one page.

## Usage

The page, the header, and the sitemap call the same loaders. Components take a parsed page. They never take a Sanity response.

```tsx
export default async function MarketingPage({
  params,
}: {
  params: Promise<{ slug?: string }>;
}) {
  const page = await loadPage({ slug: (await params).slug ?? null });
  if (!page) notFound();
  return (
    <>
      {renderPage(page)}
      <FaqJsonLd faqs={visibleFaqs(page)} />
    </>
  );
}
```

```tsx
const index = await loadSiteIndex();
const items = primaryNav(index);
```

```tsx
export default async function sitemap() {
  return marketingSitemap(getMarketingOrigin(), await loadSiteIndex());
}
```

`enablePreview` is the only draft entry. `planImport` writes nothing. `applyImport` is the only dataset write.

## Shape

Page documents own an ordered array of section objects. `testimonial` and `partner` stay documents because the homepage and the practice pages already share those quotes and logos. Product and promotion sections store Convex ids. After the CMS read, the loader resolves those ids through `parsePublicHighlight` and `publicPromotionCopy`. Per foundational-thinking, the page is the unit of edit, preview, and invalidation. Per model-the-domain, page kind and section kind are discriminated unions. Per laziness-protocol, shop, account, and cart links stay in `links.ts`.

```ts
type PublicSlug = string & { readonly __brand: "PublicSlug" };
type ProductId = string & { readonly __brand: "ProductId" };
type PromotionId = string & { readonly __brand: "PromotionId" };

type Page =
  | { _type: "homePage"; _id: "homePage"; slug: null; sections: Section[] }
  | {
      _type: "practicePage" | "landingPage" | "policyPage";
      _id: string;
      slug: PublicSlug;
      sections: Section[];
    };

type Section =
  | { _type: "hero"; _key: string; heading: string; body: string; image: ImageRef | null; primary: Link | null; secondary: Link | null }
  | { _type: "directory"; _key: string; heading: string }
  | { _type: "benefits"; _key: string; heading: string; items: Item[] }
  | { _type: "imageText"; _key: string; heading: string; body: string; image: ImageRef; side: "start" | "end" }
  | { _type: "orderingSteps"; _key: string; heading: string; steps: Item[] }
  | { _type: "promotionRef"; _key: string; heading: string; promotionId: PromotionId }
  | { _type: "productCollection"; _key: string; heading: string; productIds: ProductId[] }
  | { _type: "kit"; _key: string; heading: string; title: string; body: string; productIds: ProductId[] }
  | { _type: "testimonials"; _key: string; heading: string; quotes: Testimonial[] }
  | { _type: "partners"; _key: string; heading: string; logos: Partner[] }
  | { _type: "faq"; _key: string; heading: string; items: FaqItem[] }
  | { _type: "quoteCta"; _key: string; heading: string; body: string; label: string; href: PublicPath }
  | { _type: "richText"; _key: string; heading: string | null; blocks: RichBlock[] };
```

Each page also carries `title`, `seoTitle`, `seoDescription`, `includeInNav`, and `navLabel`. `siteSettings` is a singleton for the announcement and the default title. It does not store the practice list. The directory section and the header both read `SiteIndex`, the published pages that set `includeInNav`. Per encode-lessons-in-structure, one published query feeds nav, the sitemap, and the directory. An unpublish drops the link in all three.

`visibleFaqs` walks `sections` for `faq` and returns the items the accordion renders. `faqJsonLd` takes that array. An empty array omits the FAQ node. `HOME_FAQS` leaves in this same unit.

```ts
function loadPage(input: { slug: PublicSlug | null }): Promise<Page | null>;
function loadSiteIndex(): Promise<SiteIndex>;
function visibleFaqs(page: Page): readonly FaqItem[];
function renderPage(page: Page): ReactNode;
function primaryNav(index: SiteIndex): NavItem[];
function enablePreview(input: { secret: string | null; slug: string | null }): Promise<PublicPath>;
function invalidatePublished(body: unknown, secret: string | null): Promise<void>;
function planImport(input: { fixture: boolean }): ImportManifest;
function applyImport(manifest: ImportManifest): Promise<ApplyReport>;
function parsePage(raw: unknown): Page | null;
function resolvePublicProducts(ids: readonly ProductId[]): Promise<PublicHighlight[]>;
function resolvePublicPromotion(id: PromotionId): Promise<PublicPromo | null>;
```

Those functions are the whole caller API. They hide GROQ, token choice, cache tags, and the raw Convex row. Per minimize-reader-load, a reader traces a slug to pixels through `load.ts`, `parse.ts`, and `registry.tsx`. Per boundary-discipline, `parsePage` is the only Sanity-to-`Page` boundary. Renderers trust `Section`. Per type-system-discipline, brands come from the slug and id parsers, and the registry ends on `never`.

### Modules

- `sanity/schemaTypes/` owns the documents, the section union, and the slug rule.
- `sanity/queries.ts` owns GROQ. Generated query types stop at `parsePage`.
- `lib/content/load.ts` branches published and draft before any cache helper.
- `lib/content/slug-policy.ts` is the reserved list for Studio, import, and preview.
- `lib/content/resolve-public.ts` maps Convex ids to public cards.
- `components/sections/registry.tsx` is the exhaustive switch.
- `app/api/draft/route.ts` and `app/api/revalidate/route.ts` hold the secrets.
- `app/studio/[[...tool]]/page.tsx` mounts Studio.
- `scripts/import-content.ts` plans and applies. `scripts/check-manifest.ts` diffs a second plan against the first.

### Published and draft paths

Published reads use dataset `development`, the CDN, and no token. `loadPublishedPage` uses `use cache` and `cacheTag` for `page:<id>`, `site-index`, and each `ref:<id>` of a resolved testimonial or partner. The cached value is the parsed `Page` and `PublicHighlight` cards. The raw Convex row stays out of that cache. A row with no public price never becomes a card.

Draft reads run only when `draftMode().isEnabled`. The installed draft-mode guide says a `use cache` scope re-executes and is not stored while Draft Mode is on, and the response is private. This design still branches before `use cache`, so draft bytes never reach `cacheTag`. The draft client sets `useCdn: false`, perspective `previewDrafts`, and `SANITY_API_READ_TOKEN`. A missing token throws a setup error and leaves the published cache untouched.

`NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET`, and `NEXT_PUBLIC_SANITY_API_VERSION` are inlined into the browser bundle. The dataset name is `development`. `SANITY_API_READ_TOKEN`, `SANITY_PREVIEW_SECRET`, and `SANITY_REVALIDATE_SECRET` stay server-only. The environment guide inlines every `NEXT_PUBLIC_` value, so Studio must not import the server client. A missing or wrong preview secret returns 401 and does not call `draftMode().enable()`. A missing revalidate secret returns 401 and expires no tag. Published pages still render when only the preview secrets are absent.

`enablePreview` compares the secret, loads the slug with the draft client, and redirects to the path stored on that document. The installed guide says a redirect to the raw query string is an open redirect. `previewRedirectPath` accepts `/` or one slug that already passed the reserved-slug check. It rejects a scheme, `//`, a backslash, and an encoded separator.

The webhook calls `revalidateTag(tag, { expire: 0 })`. The installed `updateTag` page limits that function to Server Actions. A page, site settings, an unpublish, or a delete expires `page:<id>` and `site-index`. A testimonial or partner expires `ref:<id>`.

### Import

`planImport({ fixture: false })` reads the M1 defaults and the policy HTML, writes a manifest, and exits. Document ids are `siteSettings`, `homePage`, `practicePage.<slug>`, `policyPage.<slug>`, `testimonial.<sha1>`, and `partner.<name slug>`. Each asset row stores the source path, the sha1, and the Sanity asset id for those bytes. `applyImport` calls `createOrReplace` on those ids. A second run replaces the same ids and uploads the same bytes. A crash mid-loop leaves a subset of those ids, and the next run fills the rest. Per make-operations-idempotent, the end state does not depend on the earlier attempt.

Testimonials, partner claims, stale promotions, and questionable catalog references are rows with `publish: false`. Apply writes them as drafts on `development`. The manifest records the Convex promotion description that contains internal merchandising text and copies none of that sentence into a published field. Each policy HTML file gets a transform row with its path, block count, and content hash. `planImport({ fixture: true })` may set `publish: true` on local synthetic copy. The shared `development` apply ignores that flag. An isolated fixture dataset may honor it.

### Slugs and renderer

`slug-policy.ts` reserves `products`, `categories`, `search`, `cart`, `checkout`, `account`, `sign-in`, `sign-up`, `manage`, `api`, `studio`, `contact`, `sanity`, `sitemap.xml`, `robots.txt`, and `llms.txt`. A public slug matches one lowercase segment. Studio validation and `planImport` reject a reserved slug and a slug owned by another page id. Home has no slug.

`renderPage` switches on `section._type` and ends on `never`. The hero is the only `h1`. Schema validation allows one hero on home and practice pages. A second published hero renders as an `h2`. DOM ids use `_key`. A product or promotion that fails the public parse is omitted. An empty collection shows the shop link.

Per outcome-oriented-execution, this unit deletes `homepage-defaults`, `practice-solution-defaults`, `HOME_FAQS`, and the practice allowlist once the manifest reconciles. `verify-public-boundaries.ts` then asserts the slug policy and index-driven routes. The CMS query is the only page loader.

## Synthesis decision

No arena ran. This runner rejects reusable section documents as the base. Embedded sections are the base. The graft from the reference idea is `testimonial` and `partner` documents inside those sections, plus Convex ids. A later shared ordering explainer can be one singleton. It does not need a section library.

## Tradeoffs accepted

- We accept duplicated section copy across pages in exchange for one Presentation path, one page cache tag, and an edit that stays on the page the editor opened.
- We accept a testimonial edit expiring every page that references it in exchange for one quote document.
- We accept a hard preview error when the read token is absent in exchange for a published cache that cannot hold draft copy.
- We accept no production dataset in this unit in exchange for a name nobody has configured.
- We accept deleting the static loaders in the same change in exchange for one authority. The import manifest is the rollback record.

## Alternatives considered

A page that stores references to section documents lets an editor reuse one benefits block. The field path then points at the section document, while reorder writes the page array. Publishing that section changes every referencing page, and the webhook has to query reverse references or it leaves a stale page. The M1 corpus shares quotes and logos, which remain documents. It does not share heroes or benefit lists. The extra document shows sharing, reverse lookup, and a second Studio pane to the editor.

A free Portable Text page would let authors insert blocks the registry does not own. The section union is the closed list the plan already requires.

## Open questions and risks

- Which person publishes a testimonial after evidence exists? The sketch leaves that as a Studio publish of the draft. It adds no review workflow.
- Does M2 keep `/contact` in code? This sketch does, until M3.
- Will the Presentation package that execution installs map drag and drop onto this embedded array? M1 has no Sanity dependency. This session did not install one or open Presentation.

## Next implementation step

Add `practicePage` and `homePage` with embedded `hero` and `benefits`, the published `loadPage` branch, and those two registry arms, then dry-run `urgent-care-solutions`.

## Unresolved test gates

Reserved-slug, duplicate-slug, draft-isolation, import-retry, reference-resolution, and shared FAQ JSON-LD checks are unwritten. Live lanes 1 through 10, the 60-second publish probe, and the LCP comparison against M1 are unrun. Preview secrets are unspecified. No screenshot or review video exists.
