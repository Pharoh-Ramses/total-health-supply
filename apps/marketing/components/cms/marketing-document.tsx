import { PortableText, type PortableTextComponents } from "@portabletext/react";
import Image from "next/image";
import { draftMode } from "next/headers";
import { createDataAttribute, stegaClean } from "next-sanity";

import { AppAnchor } from "@/components/app-anchor";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { ShopSearchForm } from "@/components/shop-search-form";
import { imageSourceFromAsset, sanityImageUrl } from "@/lib/cms/images";
import { publicIndexEntries } from "@/lib/cms/index-model";
import { hrefForLink } from "@/lib/cms/links";
import { visiblePlainText } from "@/lib/cms/portable-text";
import { itemDomId, sectionDomId } from "@/lib/cms/paths";
import { readPublishedIndex } from "@/lib/cms/readers";
import type { MarketingLink, MarketingPage, MarketingSection } from "@/lib/cms/types";
import {
  collectionDiagnostics,
  orderCuratedHighlights,
  suppliesHeading,
} from "@/lib/featured-supplies";
import type { PublicHighlight } from "@/lib/highlights";
import {
  getLiveCatalogCounts,
  getPublicHighlightsByIds,
  getPublicPromotionsById,
  type PublicPromotionCard,
} from "@/lib/public-catalog";
import { faqJsonLd, itemListJsonLd, jsonLdGraph, webPageJsonLd } from "@/lib/seo/json-ld";
import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo/metadata";
import { studioUrl } from "@/sanity/project";

const portableTextComponents: PortableTextComponents = {
  block: {
    normal: ({ children }) => <p className="text-pretty text-ink-secondary">{children}</p>,
    h2: ({ children }) => (
      <h3 className="font-display text-2xl font-semibold text-ink">{children}</h3>
    ),
    h3: ({ children }) => (
      <h4 className="font-display text-xl font-semibold text-ink">{children}</h4>
    ),
  },
  marks: {
    link: ({ children, value }) => {
      const href = typeof value?.href === "string" ? stegaClean(value.href) : "";
      const allowed =
        href.startsWith("https://") || href.startsWith("http://") || href.startsWith("mailto:") || href.startsWith("tel:");
      if (!allowed) return <>{children}</>;
      return (
        <a href={href} className="text-primary underline underline-offset-2">
          {children}
        </a>
      );
    },
  },
  types: {
    image: ({ value }) => {
      const alt = typeof value?.alt === "string" ? value.alt : "";
      const src = sanityImageUrl(value);
      if (!src || !alt) return null;
      return (
        <Image
          src={src}
          alt={alt}
          width={1600}
          height={900}
          className="mt-4 h-auto w-full rounded-lg"
        />
      );
    },
  },
};

type RenderContext = {
  page: MarketingPage;
  productCount: number | null;
  brandCount: number | null;
  promotions: Map<string, PublicPromotionCard>;
  highlights: PublicHighlight[];
  highlightsUnavailable: boolean;
  draft: boolean;
  directory: Array<{ id: string; title: string; label: string; href: string }>;
};

export async function MarketingDocument({
  page,
  path,
}: {
  page: MarketingPage;
  path: "/" | `/${string}`;
}) {
  const draft = (await draftMode()).isEnabled;
  const context = await renderContext(page, draft);
  let directorySeen = false;
  const sections = page.sections.filter((section) => {
    if (section._type !== "practiceDirectory") return true;
    if (directorySeen || !draft) return false;
    directorySeen = true;
    return true;
  });
  const faqs = faqPairs(page);
  const title = stegaClean(page.seo?.title)?.trim() || stegaClean(page.title) || "Page";
  const description =
    stegaClean(page.seo?.description)?.trim() || SITE_DEFAULT_DESCRIPTION;
  const graph = [
    webPageJsonLd({ name: title, description, path }),
    ...(faqs.length > 0 ? [faqJsonLd(faqs)] : []),
  ];

  return (
    <>
      <JsonLdScript data={jsonLdGraph(graph)} />
      {path !== "/" ? (
        <div className="mx-auto w-full max-w-7xl px-6 pt-8">
          <Breadcrumbs
            items={[
              { name: "Home", href: "/" },
              { name: stegaClean(page.title) ?? page.title ?? "Page" },
            ]}
          />
        </div>
      ) : null}
      {sections.map((section) => (
        <SectionFrame key={section._key} page={page} section={section}>
          <SectionBody section={section} context={context} />
        </SectionFrame>
      ))}
    </>
  );
}

async function renderContext(page: MarketingPage, draft: boolean): Promise<RenderContext> {
  const needsCounts = page.sections.some(
    (section) =>
      section._type === "benefits" &&
      section.items?.some(
        (item) => item.countSource === "products" || item.countSource === "brands",
      ),
  );
  const promotionIds = page.sections.flatMap((section) =>
    section._type === "promotionReference" ? (section.promotionIds ?? []) : [],
  );
  const productIds = page.sections.flatMap((section) => {
    if (section._type === "productCollection") return section.productIds ?? [];
    if (section._type === "workflowKit") {
      return (section.kits ?? []).flatMap((kit) => kit.productIds ?? []);
    }
    return [];
  });
  const needsDirectory =
    draft &&
    page.sections.some(
      (section) => section._type === "practiceDirectory" && section.mode === "published",
    );

  const [counts, promotions, highlights, index] = await Promise.all([
    needsCounts ? getLiveCatalogCounts() : Promise.resolve(null),
    promotionIds.length > 0
      ? getPublicPromotionsById(promotionIds)
      : Promise.resolve(new Map<string, PublicPromotionCard>()),
    productIds.length > 0 ? getPublicHighlightsByIds(productIds) : Promise.resolve([]),
    needsDirectory ? readPublishedIndex({ stega: false }) : Promise.resolve(null),
  ]);

  return {
    page,
    productCount: counts?.productCount ?? null,
    brandCount: counts?.brandCount ?? null,
    promotions,
    highlights: highlights ?? [],
    highlightsUnavailable: highlights === null,
    draft,
    directory: index
      ? publicIndexEntries(index)
          .filter((entry) => entry.kind === "practice")
          .map((entry) => ({
            id: entry.path,
            title: entry.title,
            label: entry.label,
            href: entry.path,
          }))
      : [],
  };
}

function faqPairs(page: MarketingPage): Array<{ question: string; answer: string }> {
  const pairs: Array<{ question: string; answer: string }> = [];
  for (const section of page.sections) {
    if (section._type !== "faq") continue;
    for (const item of section.items) {
      const answer = visiblePlainText(item.answer);
      const cleanQuestion = stegaClean(item.question).trim();
      if (!cleanQuestion || !answer) continue;
      pairs.push({ question: cleanQuestion, answer });
    }
  }
  return pairs;
}

function SectionFrame({
  page,
  section,
  children,
}: {
  page: MarketingPage;
  section: MarketingSection;
  children: React.ReactNode;
}) {
  return (
    <section
      id={sectionDomId(page._id, section._key)}
      data-sanity={attribute(page._id, page._type, `sections[_key=="${safeKey(section._key)}"]`)}
      aria-labelledby={`${sectionDomId(page._id, section._key)}-heading`}
      className="border-b border-border"
    >
      {children}
    </section>
  );
}

function SectionBody({
  section,
  context,
}: {
  section: MarketingSection;
  context: RenderContext;
}) {
  switch (section._type) {
    case "hero":
      return <HeroSection section={section} context={context} />;
    case "practiceDirectory":
      return <DirectorySection section={section} context={context} />;
    case "benefits":
      return <BenefitsSection section={section} context={context} />;
    case "imageText":
      return <ImageTextSection section={section} context={context} />;
    case "orderingSteps":
      return <StepsSection section={section} context={context} />;
    case "promotionReference":
      return <PromotionSection section={section} context={context} />;
    case "productCollection":
      return <ProductSection section={section} context={context} />;
    case "workflowKit":
      return <KitSection section={section} context={context} />;
    case "testimonials":
      return <TestimonialsSection section={section} context={context} />;
    case "partners":
      return <PartnersSection section={section} context={context} />;
    case "faq":
      return <FaqSection section={section} context={context} />;
    case "quoteCta":
      return <QuoteSection section={section} context={context} />;
    case "richText":
      return <RichTextSection section={section} context={context} />;
    default: {
      const unreachable: never = section;
      return unreachable;
    }
  }
}

function HeroSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "hero" }>;
  context: RenderContext;
}) {
  const image = sanityImageUrl(imageSourceFromAsset(section.image));
  const alt = section.image?.alt ? stegaClean(section.image.alt) : "";
  return (
    <div className="relative overflow-hidden bg-[linear-gradient(180deg,var(--color-primary-subtle)_0%,var(--color-bg)_42%,var(--color-bg)_100%)]">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-6 py-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:py-16">
        <div>
          {section.eyebrow ? (
            <p className="font-display text-sm font-semibold text-primary">{section.eyebrow}</p>
          ) : (
            <p className="font-display text-sm font-semibold text-primary">{SITE_NAME}</p>
          )}
          <h1
            id={headingId(context.page, section._key)}
            className="mt-3 max-w-xl text-balance font-display text-[clamp(2.25rem,5vw+0.5rem,3.5rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink"
          >
            {section.heading}
          </h1>
          {section.summary ? (
            <p className="mt-4 max-w-lg text-pretty text-lg text-ink-secondary">{section.summary}</p>
          ) : null}
          {context.page._type === "homePage" ? (
            <div className="mt-7 max-w-xl">
              <ShopSearchForm variant="hero" />
            </div>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-3">
            <CmsLink link={section.primaryLink} className={primaryButtonClass} />
            <CmsLink link={section.secondaryLink} className={secondaryButtonClass} />
          </div>
        </div>
        {image && alt ? (
          <div className="relative min-h-[280px] overflow-hidden rounded-xl border border-border">
            <Image src={image} alt={alt} fill className="object-cover" sizes="(min-width: 1024px) 40vw, 100vw" />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function DirectorySection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "practiceDirectory" }>;
  context: RenderContext;
}) {
  if (!context.draft) return null;
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-6">
      <p className="rounded-md border border-border bg-surface px-4 py-3 text-sm text-ink-secondary">
        Editor note for {stegaClean(section.heading)}: care settings are listed once, in the header.
        This section is not shown on the public page.
      </p>
    </div>
  );
}

function BenefitsSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "benefits" }>;
  context: RenderContext;
}) {
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-14">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {(section.items ?? []).map((item) => {
          const value = statValue(item, context);
          if (item.countSource === "products" || item.countSource === "brands") {
            if (!value) return null;
          }
          return (
            <li
              key={item._key}
              id={itemDomId(context.page._id, section._key, item._key)}
              data-sanity={attribute(
                context.page._id,
                context.page._type,
                `sections[_key=="${safeKey(section._key)}"].items[_key=="${safeKey(item._key)}"]`,
              )}
              className="rounded-lg border border-border bg-surface p-5"
            >
              {value ? (
                <p className="font-display text-3xl font-semibold text-primary">{value}</p>
              ) : null}
              <h3 className="font-display text-lg font-semibold text-ink">{item.title}</h3>
              {item.text ? <p className="mt-2 text-sm text-ink-secondary">{item.text}</p> : null}
              <CmsLink link={item.link} className="mt-3 inline-flex text-sm font-medium text-primary" />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ImageTextSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "imageText" }>;
  context: RenderContext;
}) {
  const image = sanityImageUrl(imageSourceFromAsset(section.image));
  const reversed = section.alignment === "end";
  return (
    <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-6 py-14 lg:grid-cols-2">
      <div className={reversed ? "lg:order-2" : undefined}>
        <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
        {section.body ? (
          <div className="mt-4 space-y-3">
            <PortableText value={section.body} components={portableTextComponents} />
          </div>
        ) : null}
        <CmsLink link={section.link} className={primaryButtonClass} />
      </div>
      {image && section.image?.alt ? (
        <Image
          src={image}
          alt={stegaClean(section.image.alt)}
          width={1200}
          height={800}
          className="h-auto w-full rounded-xl"
        />
      ) : null}
    </div>
  );
}

function StepsSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "orderingSteps" }>;
  context: RenderContext;
}) {
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-14">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ol className="mt-8 grid gap-4 md:grid-cols-3">
        {section.steps.map((step, index) => (
          <li key={step._key} id={itemDomId(context.page._id, section._key, step._key)} className="rounded-lg border border-border p-5">
            <p className="font-display text-sm font-semibold text-primary">{index + 1}</p>
            <h3 className="mt-2 font-display text-lg font-semibold text-ink">{step.title}</h3>
            <p className="mt-2 text-sm text-ink-secondary">{step.text}</p>
            <CmsLink link={step.link} className="mt-3 inline-flex text-sm font-medium text-primary" />
          </li>
        ))}
      </ol>
    </div>
  );
}

function PromotionSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "promotionReference" }>;
  context: RenderContext;
}) {
  const cards = (section.promotionIds ?? [])
    .map((id) => context.promotions.get(stegaClean(id)))
    .filter((card): card is PublicPromotionCard => Boolean(card));
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-14">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul className="mt-8 grid gap-4 md:grid-cols-2">
        {cards.map((card) => (
          <li key={card.id} className="rounded-lg border border-border p-5">
            <h3 className="font-display text-xl font-semibold text-ink">{card.headline}</h3>
            {card.description ? (
              <p className="mt-2 text-sm text-ink-secondary">{card.description}</p>
            ) : null}
            <AppAnchor href={card.href} className="mt-4 inline-flex text-sm font-medium text-primary">
              Shop now
            </AppAnchor>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProductSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "productCollection" }>;
  context: RenderContext;
}) {
  const ids = (section.productIds ?? []).map((id) => stegaClean(id)).filter(Boolean);
  const curated = orderCuratedHighlights(ids, context.highlights);
  const heading = suppliesHeading(stegaClean(section.heading));
  const category = stegaClean(section.categorySlug)?.trim();
  const shopHref = category ? `/categories/${category}` : "/products";
  const notes = collectionDiagnostics({
    missing: curated.missing,
    heldForReview: curated.heldForReview,
    unavailable: context.highlightsUnavailable,
  });
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-14">
      <SectionHeading page={context.page} sectionKey={section._key} text={heading} />
      {curated.products.length > 0 ? (
        <>
          <JsonLdScript
            data={itemListJsonLd({
              name: heading,
              items: curated.products.map((product) => ({
                name: product.title,
                path: `/products/${product.slug}`,
                image: product.imageUrl,
              })),
            })}
          />
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {curated.products.map((product) => (
              <li key={product.id} className="rounded-lg border border-border p-4">
                <AppAnchor href={`/products/${product.slug}`} className="font-display text-sm font-medium text-ink">
                  {product.title}
                </AppAnchor>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <AppAnchor href={shopHref} className="mt-4 inline-flex text-sm font-medium text-primary">
          Shop supplies
        </AppAnchor>
      )}
      {context.draft && notes.length > 0 ? (
        <ul className="mt-4 space-y-2 text-sm text-ink-secondary">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function KitSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "workflowKit" }>;
  context: RenderContext;
}) {
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-14">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul className="mt-8 grid gap-4 md:grid-cols-2">
        {(section.kits ?? []).map((kit) => {
          const curated = orderCuratedHighlights(
            (kit.productIds ?? []).map((id) => stegaClean(id)).filter(Boolean),
            context.highlights,
          );
          const products = curated.products;
          return (
            <li key={kit._key} id={itemDomId(context.page._id, section._key, kit._key)} className="rounded-lg border border-border p-5">
              <h3 className="font-display text-lg font-semibold text-ink">{kit.title}</h3>
              {kit.description ? (
                <p className="mt-2 text-sm text-ink-secondary">{kit.description}</p>
              ) : null}
              {products.length > 0 ? (
                <ul className="mt-3 space-y-1">
                  {products.map((product) => (
                    <li key={product.id}>
                      <AppAnchor href={`/products/${product.slug}`} className="text-sm text-primary">
                        {product.title}
                      </AppAnchor>
                    </li>
                  ))}
                </ul>
              ) : (
                <AppAnchor href="/products" className="mt-3 inline-flex text-sm font-medium text-primary">
                  Shop supplies
                </AppAnchor>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TestimonialsSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "testimonials" }>;
  context: RenderContext;
}) {
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-14">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul className="mt-8 grid gap-4 lg:grid-cols-3">
        {(section.items ?? []).map((item) => (
          <li key={item._id} className="rounded-lg border border-border bg-surface p-5">
            <blockquote className="text-pretty text-ink">{item.quote}</blockquote>
            <p className="mt-4 font-display text-sm font-semibold text-ink">{item.author}</p>
            {item.role || item.organization ? (
              <p className="text-sm text-ink-secondary">
                {[item.role, item.organization].filter(Boolean).join(", ")}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PartnersSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "partners" }>;
  context: RenderContext;
}) {
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-14">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul className="mt-8 flex flex-wrap gap-3">
        {(section.items ?? []).map((partner) => {
          const href = partner.url && stegaClean(partner.url).startsWith("https://")
            ? stegaClean(partner.url)
            : null;
          const name = <span className="font-display text-sm font-medium text-ink">{partner.name}</span>;
          return (
            <li key={partner._id} className="rounded-full border border-border px-4 py-2">
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {name}
                </a>
              ) : (
                name
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FaqSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "faq" }>;
  context: RenderContext;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-14">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <div className="mt-8 space-y-6">
        {section.items.map((item) => (
          <article key={item._key} id={itemDomId(context.page._id, section._key, item._key)}>
            <h3 className="font-display text-lg font-semibold text-ink">{item.question}</h3>
            <div className="mt-2 space-y-3">
              <PortableText value={item.answer} components={portableTextComponents} />
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function QuoteSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "quoteCta" }>;
  context: RenderContext;
}) {
  const practice =
    context.page._type === "practicePage"
      ? stegaClean(context.page.directoryLabel || context.page.title || "").trim()
      : "";
  const href = practice
    ? `/request-a-quote?practice=${encodeURIComponent(practice)}`
    : "/request-a-quote";
  const label = stegaClean(section.link?.label ?? "").trim() || "Request pricing";
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-14 text-center">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      {section.text ? <p className="mt-3 text-ink-secondary">{section.text}</p> : null}
      <p className="mt-3 text-sm text-ink-secondary">
        A pricing request is not an agreed price or an order.
      </p>
      <div className="mt-5">
        <AppAnchor href={href} className={primaryButtonClass}>
          {label}
        </AppAnchor>
      </div>
    </div>
  );
}

function RichTextSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "richText" }>;
  context: RenderContext;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-6 py-14">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <PortableText value={section.body} components={portableTextComponents} />
    </div>
  );
}

function SectionHeading({
  page,
  sectionKey,
  text,
}: {
  page: MarketingPage;
  sectionKey: string;
  text: string | null;
}) {
  if (!text) return null;
  return (
    <h2 id={headingId(page, sectionKey)} className="font-display text-3xl font-semibold text-ink">
      {text}
    </h2>
  );
}

function CmsLink({
  link,
  className,
}: {
  link: MarketingLink | null;
  className: string;
}) {
  if (!link) return null;
  const href = hrefForLink(link);
  if (!href) return null;
  const external = href.startsWith("https://");
  return (
    <AppAnchor
      href={href}
      className={className}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
    >
      {link.label}
    </AppAnchor>
  );
}

function statValue(
  item: { value: string | null; countSource: "brands" | "none" | "products" | null },
  context: RenderContext,
): string | null {
  if (item.countSource === "products") {
    return context.productCount == null ? null : formatCount(context.productCount);
  }
  if (item.countSource === "brands") {
    return context.brandCount == null ? null : formatCount(context.brandCount);
  }
  const value = item.value ? stegaClean(item.value).trim() : "";
  return value || null;
}

function formatCount(count: number): string {
  return new Intl.NumberFormat("en-US").format(count);
}

function headingId(page: MarketingPage, sectionKey: string): string {
  return `${sectionDomId(page._id, sectionKey)}-heading`;
}

function attribute(id: string, type: string, path: string): string {
  return createDataAttribute({ id, type, path, baseUrl: studioUrl }).toString();
}

function safeKey(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "");
}

const primaryButtonClass =
  "inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg hover:bg-primary-hover";
const secondaryButtonClass =
  "inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg/80 px-5 font-display text-sm font-medium text-ink hover:bg-surface";
