import { PortableText, type PortableTextComponents } from "@portabletext/react";
import Image from "next/image";
import { draftMode } from "next/headers";
import { createDataAttribute, stegaClean } from "next-sanity";

import { AppAnchor } from "@/components/app-anchor";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { PublicHighlightCard } from "@/components/public-highlight-card";
import { ShopSearchForm } from "@/components/shop-search-form";
import {
  paintPracticeDirectory,
  resolvePracticeDirectory,
  type PracticeDirectoryModel,
} from "@/lib/cms/directory";
import { imageSourceFromAsset, sanityImageUrl } from "@/lib/cms/images";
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
import { SITE_DEFAULT_DESCRIPTION } from "@/lib/seo/metadata";
import { studioUrl } from "@/sanity/project";

type PartnerItem = NonNullable<Extract<MarketingSection, { _type: "partners" }>["items"]>[number];

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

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
        <a href={href} className={`text-primary underline underline-offset-2 ${focusRing}`}>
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
  directories: Map<string, PracticeDirectoryModel>;
};

const sectionPad = "mx-auto w-full max-w-7xl px-6 py-14 sm:py-16 lg:py-20";

export async function MarketingDocument({
  page,
  path,
}: {
  page: MarketingPage;
  path: "/" | `/${string}`;
}) {
  const draft = (await draftMode()).isEnabled;
  const context = await renderContext(page, draft);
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
      {page.sections.map((section) => {
        if (section._type === "practiceDirectory") {
          const model = context.directories.get(section._key) ?? { links: [], omitted: [] };
          if (!paintPracticeDirectory(model.links.length, context.draft)) return null;
        }
        return (
          <SectionFrame key={section._key} page={page} section={section}>
            <SectionBody section={section} context={context} />
          </SectionFrame>
        );
      })}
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
  const directorySections = page.sections.filter(
    (section) => section._type === "practiceDirectory",
  );

  const [counts, promotions, highlights, index] = await Promise.all([
    needsCounts ? getLiveCatalogCounts() : Promise.resolve(null),
    promotionIds.length > 0
      ? getPublicPromotionsById(promotionIds)
      : Promise.resolve(new Map<string, PublicPromotionCard>()),
    productIds.length > 0 ? getPublicHighlightsByIds(productIds) : Promise.resolve([]),
    directorySections.length > 0 ? readPublishedIndex() : Promise.resolve(null),
  ]);

  const directories = new Map<string, PracticeDirectoryModel>();
  if (index) {
    for (const section of directorySections) {
      directories.set(section._key, resolvePracticeDirectory(section, index));
    }
  }

  return {
    page,
    productCount: counts?.productCount ?? null,
    brandCount: counts?.brandCount ?? null,
    promotions,
    highlights: highlights ?? [],
    highlightsUnavailable: highlights === null,
    draft,
    directories,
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
      className={sectionTone(section._type)}
    >
      {children}
    </section>
  );
}

function sectionTone(type: MarketingSection["_type"]): string {
  switch (type) {
    case "practiceDirectory":
      return "bg-primary-subtle/70";
    case "quoteCta":
      return "bg-primary-subtle/40";
    case "partners":
      return "bg-surface/60";
    case "faq":
      return "bg-surface/30";
    case "hero":
    case "benefits":
    case "imageText":
    case "orderingSteps":
    case "promotionReference":
    case "productCollection":
    case "workflowKit":
    case "testimonials":
    case "richText":
      return "";
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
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
  const hasImage = Boolean(image && alt);
  const primary = hrefForLink(section.primaryLink);
  const secondary = hrefForLink(section.secondaryLink);
  return (
    <div className="relative overflow-hidden border-b border-border bg-[linear-gradient(180deg,var(--color-primary-subtle)_0%,var(--color-bg)_42%,var(--color-bg)_100%)]">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_at_top,oklch(0.69_0.12_238/0.18),transparent_70%)]"
        aria-hidden
      />
      <div className={`relative mx-auto grid w-full max-w-7xl gap-10 px-6 py-14 lg:items-center lg:gap-14 lg:py-20 ${hasImage ? "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]" : "justify-items-center text-center"}`}>
        <div>
          {section.eyebrow ? (
            <p className="font-display text-sm font-semibold tracking-tight text-primary">
              {section.eyebrow}
            </p>
          ) : null}
          <h1
            id={headingId(context.page, section._key)}
            className={`mt-3 text-balance font-display text-[clamp(2.25rem,5vw+0.5rem,3.5rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-ink ${hasImage ? "max-w-2xl" : "mx-auto max-w-4xl"}`}
          >
            {section.heading}
          </h1>
          {section.summary ? (
            <p className={`mt-5 max-w-xl text-pretty text-lg text-ink-secondary ${hasImage ? "" : "mx-auto"}`}>{section.summary}</p>
          ) : null}
          {context.page._type === "homePage" ? (
            <div className={`mt-8 max-w-xl ${hasImage ? "" : "mx-auto"}`}>
              <ShopSearchForm variant="hero" />
            </div>
          ) : null}
          {primary || secondary ? (
            <div className={`mt-8 flex flex-wrap gap-3 ${hasImage ? "" : "justify-center"}`}>
              <CmsLink link={section.primaryLink} className={primaryButtonClass} />
              <CmsLink link={section.secondaryLink} className={secondaryButtonClass} />
            </div>
          ) : null}
        </div>
        {image && alt ? (
          <div className="relative min-h-[280px] overflow-hidden rounded-xl border border-border lg:min-h-[380px]">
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
  const model = context.directories.get(section._key) ?? { links: [], omitted: [] };
  return (
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      {model.links.length > 0 ? (
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {model.links.map((link) => (
            <li key={link.id} id={itemDomId(context.page._id, section._key, link.id)}>
              <AppAnchor
                href={link.href}
                className={`flex min-h-11 items-center rounded-lg border border-border/80 bg-bg px-4 py-3 font-display text-sm font-medium text-ink transition-colors hover:border-border-strong hover:text-primary ${focusRing}`}
              >
                {link.label}
              </AppAnchor>
            </li>
          ))}
        </ul>
      ) : null}
      {context.draft ? <DirectoryDiagnostic section={section} model={model} /> : null}
    </div>
  );
}

function DirectoryDiagnostic({
  section,
  model,
}: {
  section: Extract<MarketingSection, { _type: "practiceDirectory" }>;
  model: PracticeDirectoryModel;
}) {
  const notes: string[] = [];
  if (model.omitted.length > 0) {
    notes.push(
      `These selected practices are not public destinations: ${model.omitted.join(", ")}.`,
    );
  }
  if (model.links.length === 0 && model.omitted.length === 0) {
    notes.push(
      section.mode === "published"
        ? "No public practice pages are available for this directory."
        : "This directory has no selected practices.",
    );
  }
  if (notes.length === 0) return null;
  return (
    <ul className="mt-4 space-y-2 text-sm text-ink-secondary">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}

function BenefitsSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "benefits" }>;
  context: RenderContext;
}) {
  const items = (section.items ?? []).flatMap((item) => {
    const value = statValue(item, context);
    if (item.countSource === "products" || item.countSource === "brands") {
      if (!value) return [];
    }
    return [{ item, value }];
  });

  return (
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul className={benefitGrid(section.variant)}>
        {items.map(({ item, value }) => {
          const audienceHref = section.variant === "audience" ? hrefForLink(item.link) : null;
          return (
            <li
              key={item._key}
              id={itemDomId(context.page._id, section._key, item._key)}
              data-sanity={attribute(
                context.page._id,
                context.page._type,
                `sections[_key=="${safeKey(section._key)}"].items[_key=="${safeKey(item._key)}"]`,
              )}
              className={`${benefitItemClass(section.variant)} ${section.variant === "audience" && !audienceHref ? "px-4 py-3" : ""}`}
            >
              {audienceHref ? (
                <AppAnchor
                  href={audienceHref}
                  className={`flex min-h-11 items-center justify-between gap-4 rounded-lg px-4 py-3 text-ink transition-colors hover:bg-primary-subtle ${focusRing}`}
                >
                  <div>
                    <BenefitCopy variant={section.variant} title={item.title} text={item.text} value={value} />
                  </div>
                  <span aria-hidden className="text-primary">↗</span>
                </AppAnchor>
              ) : (
                <>
                  <BenefitCopy variant={section.variant} title={item.title} text={item.text} value={value} />
                  <CmsLink link={item.link} className={`mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary ${focusRing}`} />
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function benefitGrid(variant: "audience" | "benefit" | "stat"): string {
  switch (variant) {
    case "benefit":
      return "mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-3";
    case "audience":
      return "mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
    case "stat":
      return "mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4";
    default: {
      const unreachable: never = variant;
      return unreachable;
    }
  }
}

function benefitItemClass(variant: "audience" | "benefit" | "stat"): string {
  switch (variant) {
    case "benefit":
      return "border border-border bg-transparent p-8";
    case "audience":
      return "rounded-lg bg-primary-subtle";
    case "stat":
      return "";
    default: {
      const unreachable: never = variant;
      return unreachable;
    }
  }
}

function BenefitCopy({
  variant,
  title,
  text,
  value,
}: {
  variant: "audience" | "benefit" | "stat";
  title: string;
  text: string | null;
  value: string | null;
}) {
  if (variant === "stat") {
    return (
      <>
        {value ? (
          <p className="font-display text-4xl font-semibold tracking-[-0.03em] text-primary">{value}</p>
        ) : null}
        <h3 className="mt-3 border-t border-border pt-3 font-display text-base font-semibold text-ink">
          {title}
        </h3>
        {text ? <p className="mt-2 text-pretty text-sm text-ink-secondary">{text}</p> : null}
      </>
    );
  }
  if (variant === "audience") {
    return (
      <>
        {value ? <p className="font-display text-xs font-semibold text-primary">{value}</p> : null}
        <h3 className="font-display text-sm font-semibold text-ink">{title}</h3>
        {text ? <p className="mt-1 text-pretty text-sm text-ink-secondary">{text}</p> : null}
      </>
    );
  }
  if (variant !== "benefit") {
    const unreachable: never = variant;
    return unreachable;
  }
  return (
    <>
      {value ? <p className="font-display text-sm font-semibold text-primary">{value}</p> : null}
      <h3 className="mt-2 font-display text-xl font-semibold text-ink">{title}</h3>
      {text ? <p className="mt-3 text-pretty text-ink-secondary">{text}</p> : null}
    </>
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
    <div className={`${sectionPad} grid items-center gap-10 lg:grid-cols-2 lg:gap-16`}>
      <div className={reversed ? "lg:order-2" : undefined}>
        <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
        {section.body ? (
          <div className="mt-5 space-y-3">
            <PortableText value={section.body} components={portableTextComponents} />
          </div>
        ) : null}
        <CmsLink link={section.link} className={`${primaryButtonClass} mt-6`} />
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
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ol className="mt-10 grid gap-8 md:grid-cols-3">
        {section.steps.map((step, index) => (
          <li key={step._key} id={itemDomId(context.page._id, section._key, step._key)} className="border-t border-border pt-5">
            <p className="font-display text-3xl font-semibold tracking-tight text-primary">{index + 1}</p>
            <h3 className="mt-3 font-display text-lg font-semibold text-ink">{step.title}</h3>
            <p className="mt-2 text-pretty text-sm text-ink-secondary">{step.text}</p>
            <CmsLink link={step.link} className={`mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary ${focusRing}`} />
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
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul className="mt-8 grid gap-4 md:grid-cols-2">
        {cards.map((card) => (
          <li key={card.id} className="border-l-2 border-accent bg-accent-subtle/40 px-5 py-5">
            <h3 className="font-display text-xl font-semibold text-ink">{card.headline}</h3>
            {card.description ? (
              <p className="mt-2 text-pretty text-sm text-ink-secondary">{card.description}</p>
            ) : null}
            <AppAnchor href={card.href} className={`mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary ${focusRing}`}>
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
    <div className={curated.products.length > 0 ? sectionPad : "mx-auto w-full max-w-7xl border-b border-border px-6 py-6 sm:py-8"}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SectionHeading page={context.page} sectionKey={section._key} text={heading} />
        {curated.products.length === 0 ? (
          <AppAnchor href={shopHref} className={secondaryButtonClass}>
            Shop supplies <span aria-hidden className="ml-2">→</span>
          </AppAnchor>
        ) : null}
      </div>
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
          <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {curated.products.map((product, index) => (
              <li key={product.id}>
                <PublicHighlightCard item={product} priority={index < 4} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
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
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul className="mt-10 grid gap-10 md:grid-cols-2">
        {(section.kits ?? []).map((kit) => {
          const curated = orderCuratedHighlights(
            (kit.productIds ?? []).map((id) => stegaClean(id)).filter(Boolean),
            context.highlights,
          );
          const products = curated.products;
          return (
            <li key={kit._key} id={itemDomId(context.page._id, section._key, kit._key)} className="border-t border-border pt-5">
              <h3 className="font-display text-lg font-semibold text-ink">{kit.title}</h3>
              {kit.description ? (
                <p className="mt-2 text-pretty text-sm text-ink-secondary">{kit.description}</p>
              ) : null}
              {products.length > 0 ? (
                <ul className="mt-4 space-y-1">
                  {products.map((product) => (
                    <li key={product.id}>
                      <AppAnchor href={`/products/${product.slug}`} className={`inline-flex min-h-11 items-center text-sm text-primary ${focusRing}`}>
                        {product.title}
                      </AppAnchor>
                    </li>
                  ))}
                </ul>
              ) : (
                <AppAnchor href="/products" className={`mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary ${focusRing}`}>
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
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul className="mt-10 grid gap-8 lg:grid-cols-3">
        {(section.items ?? []).map((item) => (
          <li key={item._id} className="border-l-2 border-primary pl-5">
            <blockquote className="text-pretty text-lg text-ink">{item.quote}</blockquote>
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
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} align="center" />
      <ul className="mt-8 flex flex-wrap items-center justify-center gap-x-12 gap-y-6">
        {(section.items ?? []).map((partner) => {
          const href = partner.url && stegaClean(partner.url).startsWith("https://")
            ? stegaClean(partner.url)
            : null;
          const mark = <PartnerMark partner={partner} />;
          return (
            <li key={partner._id}>
              {href ? (
                <AppAnchor
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex min-h-11 items-center ${focusRing}`}
                >
                  {mark}
                </AppAnchor>
              ) : (
                mark
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PartnerMark({ partner }: { partner: PartnerItem }) {
  const alt = stegaClean(partner.logo?.alt ?? "").trim() || stegaClean(partner.name).trim();
  const src = sanityImageUrl(imageSourceFromAsset(partner.logo), 320);
  if (src && alt) {
    return (
      <Image
        src={src}
        alt={alt}
        width={160}
        height={48}
        className="h-10 w-auto max-w-40 object-contain"
      />
    );
  }
  return (
    <span className="font-display text-lg font-semibold tracking-tight text-ink-secondary">
      {partner.name}
    </span>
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
    <div className="mx-auto w-full max-w-3xl px-6 py-14 sm:py-16 lg:py-20">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <div className="mt-8 divide-y divide-border border-y border-border">
        {section.items.map((item) => (
          <details key={item._key} id={itemDomId(context.page._id, section._key, item._key)} className="group">
            <summary
              className={`cursor-pointer list-none py-1 marker:content-none [&::-webkit-details-marker]:hidden ${focusRing}`}
            >
              <span className="flex min-h-11 items-center justify-between gap-4">
                <span className="font-display text-base font-medium text-ink">{item.question}</span>
                <span aria-hidden className="w-6 shrink-0 text-center font-display text-lg leading-none text-muted">
                  <span className="group-open:hidden">+</span>
                  <span className="hidden group-open:inline">−</span>
                </span>
              </span>
            </summary>
            <div className="space-y-3 pb-5 pr-8">
              <PortableText value={item.answer} components={portableTextComponents} />
            </div>
          </details>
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
    <div className="mx-auto w-full max-w-3xl px-6 py-16 text-center lg:py-20">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} align="center" />
      {section.text ? <p className="mt-4 text-pretty text-ink-secondary">{section.text}</p> : null}
      <p className="mt-3 text-sm text-ink-secondary">
        A pricing request is not an agreed price or an order.
      </p>
      <div className="mt-6">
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
    <div className="mx-auto w-full max-w-3xl space-y-4 px-6 py-14 sm:py-16 lg:py-20">
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <PortableText value={section.body} components={portableTextComponents} />
    </div>
  );
}

function SectionHeading({
  page,
  sectionKey,
  text,
  align = "start",
}: {
  page: MarketingPage;
  sectionKey: string;
  text: string | null;
  align?: "start" | "center";
}) {
  if (!text) return null;
  return (
    <h2
      id={headingId(page, sectionKey)}
      className={
        align === "center"
          ? "text-balance text-center font-display text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl"
          : "max-w-3xl text-balance font-display text-2xl font-semibold tracking-[-0.02em] text-ink sm:text-3xl"
      }
    >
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
  `inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-primary-hover active:scale-[0.98] motion-reduce:transform-none ${focusRing}`;
const secondaryButtonClass =
  `inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg/80 px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface ${focusRing}`;
