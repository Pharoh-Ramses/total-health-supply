# THS marketing site audit

Audit date is November 4, 2026, in the user's US/Central timezone. Source baseline is `d113f84f88ae42272bd5b47f1f0ee7b2991c58d5`. The deployed site may differ from that commit.

The scope is the [current public site](https://total-health-supply.vercel.app/), its marketing content, and the boundary with the shop. The deliverable is an audit and an executable migration plan. No application code, deployed content, customer messages, or production data changed.

## Evidence and limits

Browser inspection covered the homepage at 1280 by 800 and 390 by 844, the urgent-care landing page at mobile width, the contact page, and the mobile menu interaction. Source inspection covered the nine practice definitions, three policy pages, public layouts, navigation, content loaders, product-card dependencies, contact delivery, SEO, and workspace configuration.

Saved browser evidence is available here:

- [Desktop homepage](marketing-evidence/home-desktop.png).
- [Mobile homepage](marketing-evidence/home-mobile.png).
- [Mobile urgent-care page](marketing-evidence/practice-mobile.png).

The mobile menu stayed open after pressing Escape. The browser returned `menuOpenAfterEscape=true` and `aria-expanded=true`. No horizontal overflow was observed on the mobile homepage in that sample.

No form was submitted. Missing-provider contact behavior is a source finding, not a claim that production lacks its SendGrid configuration. Checkout, signed-in pricing, actual inventory, testimonial permissions, accessibility conformance, and performance were not certified by this audit. Images not yet loaded below the viewport were not classified as broken images.

## Keep the visual foundation

Preserve the logo, blue and teal palette, Bricolage Grotesque and Literata typography, restrained cards, practice photography, breadcrumbs, and FAQ presentation. The site already has useful page sections. A new design system or wholesale rewrite would add work without addressing the main problems.

## Fix customer trust and conversion first

1. **Contact can claim success without delivery.** Source-observed in [contact route](../apps/web/app/api/contact/route.ts), which returns `{ok: true}` when `SENDGRID_API_KEY` is missing. The form can then clear the message. Require a durable lead record or confirmed provider acceptance before success. Preserve input on failure, provide retry guidance, and announce status accessibly. Do not promise inbox delivery merely because an email provider accepted a request.
2. **Internal implementation text reaches shoppers.** Live-observed on the homepage promotion, which says that retail is set by THS merchandising rather than WMS. The urgent-care page displays an instruction to assign SKUs in WMS. Sources are [promotion rendering](../apps/web/components/home/promotions-section.tsx) and [solution products](../apps/web/components/solutions/solution-products.tsx). Replace internal language with customer benefits. Hide unconfigured collections in published pages and show diagnostics only to editors.
3. **Best sellers are not ranked by sales.** Live heading and source-observed behavior in [homepage loader](../apps/web/lib/content/get-homepage-data.ts), [catalog queries](../apps/web/lib/catalog/queries.ts), and [backend catalog paging](../packages/backend/convex/lib/catalog.ts). The frontend requests `title-asc`, but the unfiltered backend path reads `listIndex`. Import order can resemble alphabetical order, while later listings can append. It is neither a sales ranking nor a guaranteed title sort. Rename this section and its ItemList structured data to Featured supplies and require deliberate product references until a real sales ranking exists.
4. **An old expiry date appears in a featured title.** Live-observed title contains `EXP 7-31-2025`. This is evidence of stale or unresolved catalog presentation, not proof of the physical product's expiry. Flag the SKU for merchandising review and exclude it from curated marketing until reviewed. Do not silently rewrite expiry information or change inventory during this migration.
5. **Promotional prices and dispatch promises have separate authorities.** [Homepage defaults](../apps/web/lib/content/homepage-defaults.ts) hard-code $12.85 and ready-to-ship language. The [homepage route](../apps/web/app/(site)/page.tsx) prefers Convex promotion rows when present and uses defaults otherwise. The internal merchandising sentence also exists in [the seeded promotion description](../packages/backend/convex/seed.ts). Review both persisted promotion records and fallback content, and include their identities in the migration manifest. Do not assume importing static defaults corrects the live records. Listing a product does not prove immediate dispatch readiness in the confirmed operating model. Reference approved Convex campaigns and product data for transactional values. Review FAQ stock promises in [home FAQs](../apps/web/lib/seo/home-faqs.ts). Preserve the user's always-listed-as-in-stock requirement while removing unsupported delivery promises.
6. **Quote requests lack a clear conversion path.** The live homepage emphasizes three shopping actions. Add Shop supplies as the primary action and Request pricing as the secondary action. Give practice pages a context-aware quote path. Record the product or practice context in a recoverable sales request. Request submission must not accept a negotiated price or create a paid order.

## Simplify navigation and mobile scanning

- Live desktop navigation wraps Contact us onto a second line at the audited width. Simplify the marketing header to the brand, Practices, How ordering works, Contact, Shop supplies, and an account link. Use one theme control if theme switching remains.
- Two theme buttons appear in both audited viewports. Keep one control in the shared shell instead of repeating it in the account strip and header.
- Live mobile content repeats six care-setting cards and then nine practice links. Merge these into one concise practice directory. Keep the important actions above lengthy supporting content.
- Live mobile Escape dismissal fails. [Mobile navigation](../apps/web/components/mobile-nav.tsx) lacks keyboard dismissal. Use an ordinary disclosure pattern with Escape dismissal, visible focus, and focus return. Match ARIA semantics to the actual interaction.
- [Desktop navigation](../apps/web/components/header-nav.tsx) uses menu roles. Source inspection did not establish the corresponding arrow-key menu behavior. Prefer disclosure navigation, or implement the complete menu keyboard pattern.
- Practice search claims collection scope, but [product search](../apps/web/components/product-search.tsx) searches the global catalog. Offer a real scoped shop link or label the search accurately.
- [Footer configuration](../apps/web/lib/footer-config.ts) contains Credit Application without a destination. Supply a working approved route or remove the invitation. Do not confuse credit terms with approval to ship unpaid orders.

## Make claims publishable and reviewable

Treat testimonials, customer names, partner marks, shipping claims, and quantitative support claims as content that needs an accountable approver. Their appearance in defaults does not establish authenticity or permission. Import unverified claims as drafts and publish only approved evidence. Use the same FAQ records for visible answers and structured data.

## Separate three applications without splitting the customer journey

The user chose a new `apps/marketing` application. Keep `apps/web` as the shop and merchandising app and `apps/wms` as warehouse operations. Keep the shared backend in `packages/backend`.

The recommended public topology uses independently deployable Next.js zones under the existing canonical public origin. Marketing handles editorial paths and proxies explicit commerce paths to the shop. This preserves product URLs and the host-only cart cookie. Treat this as a design to prove in a deployment preview, not a tested integration. A shop subdomain remains an alternative if preserving the common origin becomes impractical.

Read the installed [Next.js multi-zone guide](../node_modules/next/dist/docs/01-app/02-guides/multi-zones.md) before implementing. It requires hard navigation between zones and unique asset routing. `assetPrefix` alone does not settle image-optimizer or public-file ownership. Test those routes, Clerk proxy paths, Server Action origins, cookies, and webhook URLs before cutover.

The image-optimizer check is an additional migration risk identified here, not a claim that the multi-zone guide explicitly documents that endpoint. Keep it as an empirical preview gate.

Remove Clerk, cart reads, cart mutations, Square, and ShipStation dependencies from the marketing shell. Use ordinary links into the shop. Public product highlights may resolve approved, public Convex data on the server. A marketing outage must not change warehouse state. Client-specific prices and acquisition costs must not enter a public content cache or Sanity dataset.

## Move the current route set deliberately

| Route group | Target owner | Migration rule |
| --- | --- | --- |
| `/` | Marketing | Preserve brand, simplify content hierarchy, and add quote conversion. |
| Nine existing `*-solutions` pages | Marketing | Preserve exact slugs and use a practice-page schema. |
| `/contact` and `/api/contact` | Marketing | Move presentation and reliable delivery together. |
| Three current policy slugs | Marketing | Preserve URLs and import approved rich text. |
| `/request-a-quote` | Marketing | New page for a sales request with product and practice context. |
| `/how-ordering-works` | Marketing | New page explaining payment, procurement, receiving, and shipping. |
| `/products`, `/categories`, `/search`, and descendants | Shop | Preserve URLs, search queries, and product sitemap shards. |
| `/cart`, `/checkout`, `/account`, `/sign-in`, `/sign-up`, and descendants | Shop | Preserve authentication, session, order, and payment behavior. |
| `/manage` and descendants | Shop | Keep pricing and promotion administration outside Sanity. |
| `/api/search`, `/api/checkout/*`, `/api/shipstation/webhook`, `/__clerk/*` | Shop | Route explicitly and preserve integration callbacks. |
| `/studio/*`, draft and revalidation endpoints | Marketing | Restrict editor operations and keep tokens server-only. |
| Metadata, public assets, robots, sitemaps, `/llms.txt` | Explicit ownership | Provide one canonical public entry set with commerce shard routing and no duplicate indexing. |

The nine practice slugs are peptides-iv, urgent-care, medspa, sud, direct-primary-care, obgyn, laboratory, assisted-living, and concierge-medical, each followed by `-solutions`. The policy slugs are `privacy-policy`, `fulfillment-policy-page`, and `credit-program-terms-and-conditions`.

## Give editors bounded page building

Use singleton site settings and homepage documents, plus practice, landing, and policy page documents. Store approved testimonials and partner records as reusable references. A settings document owns contact details, navigation, and default metadata.

Start with hero, practice directory, benefit list, image-and-text, ordering steps, promotion reference, product collection, workflow kit, testimonials, partner strip, FAQ, quote CTA, and policy rich-text sections. Map these to the existing home and solution components instead of inventing arbitrary layouts.

Editors can add, remove, and reorder approved sections. Developers own new component types, spacing variants, form processing, and commerce rules. Use per-section stable keys for DOM IDs. Enforce one page H1, reserved and unique slugs, required CTA destinations, meaningful image descriptions, and bounded lists. Generate frontend types from the CMS schemas and make renderer coverage exhaustive.

Sanity owns copy, images, SEO, and curation. Convex owns SKU identity, listed status, prices, promotion calculations, negotiated client agreements, orders, and stock. Product collections store stable identifiers and resolve published public data. Archived or unavailable references must degrade without broken cards or editor instructions.

Seed deterministic document IDs and asset references from the current content. Provide a dry-run report, draft-first import, duplicate prevention, and a manifest of imported records. Do not bulk publish unverified claims. Preview unpublished content only through authenticated editor flows. Published rendering must not leak drafts or silently mask missing CMS setup with unrelated defaults.

## Implementation recommendation

Follow the [marketing migration plan](marketing-migration-plan.md). Add the new app without routing traffic to it first. Prove one real Sanity editing loop, import the approved content, improve navigation and lead handling, then verify routing and remove obsolete shop-owned marketing code. Production deployment and domain changes remain separate approval points.
