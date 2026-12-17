import { PortableText, type PortableTextComponents } from "@portabletext/react";
import Image from "next/image";
import { draftMode } from "next/headers";
import { createDataAttribute, stegaClean } from "next-sanity";

import { AppAnchor } from "@/components/app-anchor";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ContactForm } from "@/components/contact/contact-form";
import { CreditApplicationForm } from "@/components/intake/credit-application-form";
import { IndividualInterestForm } from "@/components/intake/individual-interest-form";
import { IntakeAvailability } from "@/components/intake/intake-availability";
import { QuoteForm } from "@/components/intake/quote-form";
import { JsonLdScript } from "@/components/json-ld";
import { PublicHighlightCard } from "@/components/public-highlight-card";
import { ShopSearchForm } from "@/components/shop-search-form";
import {
  emptyPracticeDirectory,
  paintPracticeDirectory,
  resolvePracticeDirectory,
  type PracticeDirectoryModel,
} from "@/lib/cms/directory";
import { imageSourceFromAsset, sanityImageUrl } from "@/lib/cms/images";
import {
  paintIntakeFormSection,
  resolveIntakeFormSection,
  type ResolvedIntakeFormSection,
} from "@/lib/cms/intake-form-section";
import { hrefForLink } from "@/lib/cms/links";
import { visiblePlainText } from "@/lib/cms/portable-text";
import { itemDomId, sectionDomId } from "@/lib/cms/paths";
import { readPublishedIndex } from "@/lib/cms/readers";
import { groupBrowseRuns } from "@/lib/cms/section-runs";
import type { MarketingLink, MarketingPage, MarketingSection } from "@/lib/cms/types";
import { getContactForm } from "@/lib/content/get-contact-form";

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
type ProductCollectionSection = Extract<MarketingSection, { _type: "productCollection" }>;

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
  list: {
    bullet: ({ children }) => (
      <ul className="list-disc space-y-1.5 pl-6 text-ink-secondary marker:text-primary">{children}</ul>
    ),
    number: ({ children }) => (
      <ol className="list-decimal space-y-1.5 pl-6 text-ink-secondary marker:font-display marker:text-primary">
        {children}
      </ol>
    ),
  },
  listItem: ({ children }) => <li className="text-pretty pl-1">{children}</li>,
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
  path: "/" | `/${string}`;
  breadcrumb: string | null;
  productCount: number | null;
  brandCount: number | null;
  promotions: Map<string, PublicPromotionCard>;
  highlights: PublicHighlight[];
  highlightsUnavailable: boolean;
  draft: boolean;
  directories: Map<string, PracticeDirectoryModel>;
  intakeForms: Map<string, ResolvedIntakeFormSection>;
};

const sectionPad = "mx-auto w-full max-w-7xl px-6 py-12 sm:py-14 lg:py-16";

export async function MarketingDocument({
  page,
  path,
}: {
  page: MarketingPage;
  path: "/" | `/${string}`;
}) {
  const draft = (await draftMode()).isEnabled;
  const breadcrumb = path === "/" ? null : stegaClean(page.title) || "Page";
  const context = await renderContext(page, path, breadcrumb, draft);
  const faqs = faqPairs(page);
  const title = stegaClean(page.seo?.title)?.trim() || stegaClean(page.title) || "Page";
  const description =
    stegaClean(page.seo?.description)?.trim() || SITE_DEFAULT_DESCRIPTION;
  const graph = [
    webPageJsonLd({ name: title, description, path }),
    ...(faqs.length > 0 ? [faqJsonLd(faqs)] : []),
  ];

  const painted = page.sections.filter((section) => {
    if (section._type === "practiceDirectory") {
      const model = context.directories.get(section._key) ?? emptyPracticeDirectory;
      return paintPracticeDirectory(model.links.length, context.draft);
    }
    if (section._type === "intakeForm") {
      const resolved =
        context.intakeForms.get(section._key) ??
        resolveIntakeFormSection(section, page, path);
      return paintIntakeFormSection(resolved.ok, context.draft);
    }
    return true;
  });
  const runs = groupBrowseRuns(
    painted,
    (section): section is ProductCollectionSection =>
      section._type === "productCollection" &&
      curatedCollection(section, context).products.length === 0,
  );

  return (
    <>
      <JsonLdScript data={jsonLdGraph(graph)} />
      {runs.map((run) =>
        run.kind === "single" ? (
          <SectionFrame key={run.section._key} page={page} section={run.section}>
            <SectionBody section={run.section} context={context} />
          </SectionFrame>
        ) : (
          <BrowseRun key={run.sections[0]._key} sections={run.sections} context={context} />
        ),
      )}
    </>
  );
}

async function renderContext(
  page: MarketingPage,
  path: "/" | `/${string}`,
  breadcrumb: string | null,
  draft: boolean,
): Promise<RenderContext> {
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

  const intakeForms = new Map<string, ResolvedIntakeFormSection>();
  for (const section of page.sections) {
    if (section._type === "intakeForm") {
      intakeForms.set(section._key, resolveIntakeFormSection(section, page, path));
    }
  }

  return {
    page,
    path,
    breadcrumb,
    productCount: counts?.productCount ?? null,
    brandCount: counts?.brandCount ?? null,
    promotions,
    highlights: highlights ?? [],
    highlightsUnavailable: highlights === null,
    draft,
    directories,
    intakeForms,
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
  className,
  children,
}: {
  page: MarketingPage;
  section: MarketingSection;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={sectionDomId(page._id, section._key)}
      data-sanity={attribute(page._id, page._type, `sections[_key=="${safeKey(section._key)}"]`)}
      aria-labelledby={
        section._type === "productCollection" || section.heading
          ? headingId(page, section._key)
          : undefined
      }
      className={className ?? sectionTone(section._type)}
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
    case "intakeForm":
      return "border-y border-border bg-surface/60";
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
    case "intakeForm":
      return <IntakeFormSection section={section} context={context} />;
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
      {context.breadcrumb ? (
        <div className="relative mx-auto w-full max-w-7xl px-6 pt-6 sm:pt-8">
          <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: context.breadcrumb }]} />
        </div>
      ) : null}
      <div className={`relative mx-auto grid w-full max-w-7xl gap-10 px-6 lg:items-center lg:gap-14 ${context.breadcrumb ? "pb-12 pt-2 lg:pb-16" : "py-14 lg:py-20"} ${hasImage ? "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]" : "justify-items-center text-center"}`}>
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
          <div className="relative aspect-[3/2] overflow-hidden rounded-xl border border-border bg-surface">
            <Image
              src={image}
              alt={alt}
              fill
              loading="eager"
              fetchPriority="high"
              className="object-cover"
              sizes="(min-width: 1280px) 520px, (min-width: 1024px) 40vw, 100vw"
            />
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
  const model = context.directories.get(section._key) ?? emptyPracticeDirectory;
  return (
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      {model.links.length > 0 ? (
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {model.links.map((link) => (
            <li key={link.id} id={itemDomId(context.page._id, section._key, link.id)}>
              <PracticeCard link={link} />
            </li>
          ))}
        </ul>
      ) : null}
      {context.draft ? <DirectoryDiagnostic model={model} /> : null}
    </div>
  );
}

function PracticeCard({ link }: { link: PracticeDirectoryModel["links"][number] }) {
  const src = sanityImageUrl(link.image, 800);
  return (
    <AppAnchor
      href={link.href}
      className={`group flex h-full items-center gap-4 overflow-hidden rounded-xl border border-border bg-bg p-2 pr-4 transition-[border-color,box-shadow] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-border-strong hover:shadow-[var(--shadow-dropdown)] sm:flex-col sm:items-stretch sm:gap-0 sm:p-0 ${focusRing}`}
    >
      {src ? (
        <span className="relative block aspect-square w-16 shrink-0 overflow-hidden rounded-lg bg-surface sm:aspect-[2/1] sm:w-full sm:rounded-none">
          <Image
            src={src}
            alt=""
            fill
            sizes="(min-width: 1280px) 400px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 64px"
            className="object-cover transition-transform duration-[var(--duration-normal)] ease-[var(--ease-out)] group-hover:scale-[1.03] motion-reduce:scale-none"
          />
        </span>
      ) : (
        <span aria-hidden className="hidden aspect-[2/1] w-full bg-primary-subtle sm:block" />
      )}
      <span className={`flex min-h-11 flex-1 items-center justify-between gap-3 sm:px-4 sm:py-3 ${src ? "" : "pl-2"}`}>
        <span className="font-display text-base font-semibold text-ink transition-colors group-hover:text-primary">
          {link.label}
        </span>
        <span
          aria-hidden
          className="font-display text-primary transition-transform duration-[var(--duration-fast)] ease-[var(--ease-out)] group-hover:translate-x-0.5 motion-reduce:translate-none"
        >
          →
        </span>
      </span>
    </AppAnchor>
  );
}

function DirectoryDiagnostic({ model }: { model: PracticeDirectoryModel }) {
  const notes: string[] = [];
  if (model.omitted.length > 0) {
    notes.push(
      `These selected practices are not public destinations: ${model.omitted.join(", ")}.`,
    );
  }
  if (model.links.length === 0 && model.omitted.length === 0) {
    notes.push(
      model.mode === "published"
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
  if (items.length === 0) return null;

  return (
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <ul
        className={benefitGrid(
          section.variant,
          items.some(({ item }) => hrefForLink(item.link) !== null),
        )}
      >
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
              className={benefitItemClass(section.variant)}
            >
              {audienceHref ? (
                <AppAnchor
                  href={audienceHref}
                  className={`group flex h-full min-h-11 items-center justify-between gap-4 rounded-lg border border-border bg-bg px-4 py-3 text-ink transition-colors hover:border-primary/40 hover:bg-primary-subtle/60 ${focusRing}`}
                  {...(audienceHref.startsWith("https://")
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                >
                  <div>
                    <BenefitCopy variant={section.variant} title={item.title} text={item.text} value={value} />
                  </div>
                  <span
                    aria-hidden
                    className="font-display text-primary transition-transform duration-[var(--duration-fast)] ease-[var(--ease-out)] group-hover:translate-x-0.5 motion-reduce:translate-none"
                  >
                    {audienceHref.startsWith("https://") ? "↗" : "→"}
                  </span>
                </AppAnchor>
              ) : section.variant === "audience" ? (
                <div className="flex gap-3">
                  <CheckIcon />
                  <div>
                    <BenefitCopy variant={section.variant} title={item.title} text={item.text} value={value} />
                  </div>
                </div>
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

function benefitGrid(variant: "audience" | "benefit" | "stat", linked: boolean): string {
  switch (variant) {
    case "benefit":
      return "mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-3";
    case "audience":
      return linked
        ? "mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        : "mt-6 grid max-w-4xl gap-x-10 gap-y-4 sm:grid-cols-2";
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
      return "";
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
        <h3 className="text-pretty font-display text-base font-medium leading-snug text-ink">{title}</h3>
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

function CheckIcon() {
  return (
    <span
      aria-hidden
      className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-primary"
    >
      <svg className="size-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
        <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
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
  if (cards.length === 0) return null;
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

function curatedCollection(section: ProductCollectionSection, context: RenderContext) {
  const ids = (section.productIds ?? []).map((id) => stegaClean(id)).filter(Boolean);
  return orderCuratedHighlights(ids, context.highlights);
}

function ProductSection({
  section,
  context,
}: {
  section: ProductCollectionSection;
  context: RenderContext;
}) {
  const curated = curatedCollection(section, context);
  const heading = suppliesHeading(stegaClean(section.heading));
  return (
    <div className={sectionPad}>
      <SectionHeading page={context.page} sectionKey={section._key} text={heading} />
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
      <CollectionNotes section={section} context={context} />
    </div>
  );
}

function BrowseRun({
  sections,
  context,
}: {
  sections: ProductCollectionSection[];
  context: RenderContext;
}) {
  return (
    <div className="border-y border-border bg-surface/70">
      <div className="mx-auto grid w-full max-w-7xl grid-cols-2 gap-3 px-6 py-10 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5 lg:py-12">
        {sections.map((section) => (
          <SectionFrame
            key={section._key}
            page={context.page}
            section={section}
            className="group relative flex min-h-32 flex-col justify-between gap-4 rounded-lg border border-border bg-bg p-4 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:border-primary/40 hover:bg-primary-subtle/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-bg"
          >
            <CategoryTile section={section} context={context} />
          </SectionFrame>
        ))}
      </div>
    </div>
  );
}

function CategoryTile({
  section,
  context,
}: {
  section: ProductCollectionSection;
  context: RenderContext;
}) {
  const category = stegaClean(section.categorySlug)?.trim();
  return (
    <>
      <h2
        id={headingId(context.page, section._key)}
        className="text-pretty font-display text-base font-semibold leading-snug text-ink"
      >
        <AppAnchor
          href={category ? `/categories/${category}` : "/products"}
          className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none"
        >
          {suppliesHeading(stegaClean(section.heading))}
        </AppAnchor>
      </h2>
      <span aria-hidden className="font-display text-sm font-medium text-primary">
        Shop supplies{" "}
        <span className="inline-block transition-transform duration-[var(--duration-fast)] ease-[var(--ease-out)] group-hover:translate-x-0.5 motion-reduce:translate-none">
          →
        </span>
      </span>
      <CollectionNotes section={section} context={context} />
    </>
  );
}

function CollectionNotes({
  section,
  context,
}: {
  section: ProductCollectionSection;
  context: RenderContext;
}) {
  if (!context.draft) return null;
  const curated = curatedCollection(section, context);
  const notes = collectionDiagnostics({
    missing: curated.missing,
    heldForReview: curated.heldForReview,
    unavailable: context.highlightsUnavailable,
  });
  if (notes.length === 0) return null;
  return (
    <ul className="relative mt-4 space-y-2 text-sm text-ink-secondary">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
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
      <ul className="mt-8 grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
        {(section.kits ?? []).map((kit) => {
          const curated = orderCuratedHighlights(
            (kit.productIds ?? []).map((id) => stegaClean(id)).filter(Boolean),
            context.highlights,
          );
          const products = curated.products;
          const shopHref = hrefForLink(kit.link);
          const shopLabel = shopHref ? stegaClean(kit.link?.label)?.trim() : null;
          const notes = context.draft
            ? collectionDiagnostics({
                missing: curated.missing,
                heldForReview: curated.heldForReview,
                unavailable: context.highlightsUnavailable,
              })
            : [];
          return (
            <li
              key={kit._key}
              id={itemDomId(context.page._id, section._key, kit._key)}
              className="flex flex-col border-t border-border pt-5"
            >
              <h3 className="font-display text-lg font-semibold text-ink">{kit.title}</h3>
              {kit.description ? (
                <p className="mt-2 text-pretty text-sm text-ink-secondary">{kit.description}</p>
              ) : null}
              {products.length > 0 ? (
                <ul className="mt-4 divide-y divide-border border-y border-border">
                  {products.map((product) => (
                    <li key={product.id}>
                      <AppAnchor
                        href={`/products/${product.slug}`}
                        className={`flex min-h-11 items-center py-2 text-sm text-ink transition-colors duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:text-primary ${focusRing}`}
                      >
                        <span className="line-clamp-2">{product.title}</span>
                      </AppAnchor>
                    </li>
                  ))}
                </ul>
              ) : null}
              {notes.length > 0 ? (
                <ul className="mt-3 space-y-1 text-sm text-ink-secondary">
                  {notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-auto pt-3">
                <AppAnchor
                  href={shopHref ?? "/products"}
                  className={`group inline-flex min-h-11 items-center text-sm font-medium text-primary hover:text-primary-hover ${focusRing}`}
                >
                  {shopLabel || "Shop supplies"}
                  <span
                    aria-hidden
                    className="ml-2 inline-block transition-transform duration-[var(--duration-fast)] ease-[var(--ease-out)] group-hover:translate-x-0.5 motion-reduce:translate-none"
                  >
                    →
                  </span>
                </AppAnchor>
              </div>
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
    <div className={`${sectionPad} grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-16`}>
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      <div className="divide-y divide-border border-y border-border">
        {section.items.map((item) => (
          <details key={item._key} id={itemDomId(context.page._id, section._key, item._key)} className="group">
            <summary
              className={`cursor-pointer list-none rounded-sm py-2 marker:content-none [&::-webkit-details-marker]:hidden ${focusRing}`}
            >
              <span className="flex min-h-11 items-center justify-between gap-4">
                <span className="text-pretty font-display text-base font-medium text-ink transition-colors group-hover:text-primary">
                  {item.question}
                </span>
                <span
                  aria-hidden
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-ink-secondary transition-[transform,border-color,color] duration-[var(--duration-fast)] ease-[var(--ease-out)] group-open:rotate-45 group-open:border-primary/50 group-open:text-primary motion-reduce:transition-none"
                >
                  <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25">
                    <path d="M12 5v14M5 12h14" strokeLinecap="round" />
                  </svg>
                </span>
              </span>
            </summary>
            <div className="max-w-2xl space-y-3 pb-6 pr-10">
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

function IntakeFormSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "intakeForm" }>;
  context: RenderContext;
}) {
  const resolved =
    context.intakeForms.get(section._key) ??
    resolveIntakeFormSection(section, context.page, context.path);

  if (!resolved.ok) {
    return (
      <div className={sectionPad}>
        <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
        <p className="mt-4 text-sm text-ink-secondary">{resolved.reason}</p>
      </div>
    );
  }

  const showEyebrow = Boolean(section.eyebrow && stegaClean(section.eyebrow).trim());
  const showIntro = Boolean(section.intro && stegaClean(section.intro).trim());

  const copy = (
    <div>
      {showEyebrow ? (
        <p className="mb-3 font-display text-sm font-semibold tracking-tight text-primary">
          {section.eyebrow}
        </p>
      ) : null}
      <SectionHeading page={context.page} sectionKey={section._key} text={section.heading} />
      {showIntro ? (
        <p className="mt-4 max-w-2xl text-pretty text-ink-secondary">{section.intro}</p>
      ) : null}
      {resolved.highlights.length > 0 ? (
        <ul className="mt-6 space-y-2.5 border-t border-border pt-6 font-display text-sm text-ink-secondary">
          {resolved.highlights.map((item, index) => (
            <li key={`${index}-${item}`} className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );

  const formCard = (
    <div className="rounded-lg border border-border bg-bg p-6 sm:p-8">
      <IntakeAvailability>
        <EmbeddedIntakeForm resolved={resolved} />
      </IntakeAvailability>
    </div>
  );

  if (resolved.layout === "stacked") {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-8 px-6 py-12 sm:py-14 lg:py-16">
        {copy}
        {formCard}
      </div>
    );
  }

  return (
    <div className={sectionPad}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start lg:gap-14">
        {copy}
        {formCard}
      </div>
    </div>
  );
}

function EmbeddedIntakeForm({
  resolved,
}: {
  resolved: Extract<ResolvedIntakeFormSection, { ok: true }>;
}) {
  switch (resolved.formKind) {
    case "contact":
      return (
        <ContactForm
          form={getContactForm()}
          sourcePath={resolved.sourcePath}
          campaign={resolved.campaign}
        />
      );
    case "quote":
      return (
        <QuoteForm
          practiceContext={resolved.practiceContext}
          productContext={resolved.productContext}
          sourcePath={resolved.sourcePath}
          campaign={resolved.campaign}
        />
      );
    case "individual":
      return (
        <IndividualInterestForm
          sourcePath={resolved.sourcePath}
          campaign={resolved.campaign}
        />
      );
    case "credit_application":
      return (
        <CreditApplicationForm
          sourcePath={resolved.sourcePath}
          campaign={resolved.campaign}
        />
      );
    default: {
      const unreachable: never = resolved.formKind;
      return unreachable;
    }
  }
}

function RichTextSection({
  section,
  context,
}: {
  section: Extract<MarketingSection, { _type: "richText" }>;
  context: RenderContext;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-6 py-12 sm:py-14 lg:py-16">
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
    return formatCount(context.productCount);
  }
  if (item.countSource === "brands") {
    return formatCount(context.brandCount);
  }
  const value = item.value ? stegaClean(item.value).trim() : "";
  return value || null;
}

function formatCount(count: number | null): string | null {
  return count && count > 0 ? new Intl.NumberFormat("en-US").format(count) : null;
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
