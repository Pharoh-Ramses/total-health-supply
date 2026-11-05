import { policyHtmlToPortableText } from "@/lib/cms/html-policy";
import {
  contentId,
  documentIdForPath,
  documentIdForSlug,
  draftIdFor,
  sourceHash,
  stableKey,
} from "@/lib/cms/ids";
import { HOME_DOCUMENT_ID, SETTINGS_DOCUMENT_ID, parseSlug } from "@/lib/cms/paths";
import { HOME_FAQS } from "@/lib/seo/home-faqs";
import { CONTACT_EMAIL, CONTACT_PHONE } from "@/lib/contact-config";
import type { PracticeSolutionPage } from "@/lib/content/practice-solution-types";
import { FOOTER_ADDRESS } from "@/lib/footer-config";
import { SITE_NAME } from "@/lib/seo/metadata";

export const SYNTHETIC_SLUG = "m2-editor-preview";
export const SYNTHETIC_FAQ_ANSWER =
  "This page is a labeled development fixture for visual editing. It is not a Total Health Supply offer.";

export type HomepageImportSource = {
  seo: { metaTitle?: string | null; metaDescription?: string | null };
  announcement: {
    enabled: boolean;
    text: string;
    ctaLabel: string;
    ctaHref?: string | null;
  };
  heroHeadline: string;
  heroDescription: string;
  practiceNavHeadline: string;
  practiceNavLinks: Array<{ title: string; href: string; iconKey?: string | null }>;
  industrySegments: Array<{ title: string; href?: string | null }>;
  trustHeadline: string;
  trustImageUrl?: string | null;
  trustStats: Array<{
    value: string;
    label: string;
    useLiveProductCount?: boolean;
    useLiveBrandCount?: boolean;
  }>;
  testimonialsHeadline: string;
  testimonials: Array<{
    quote: string;
    author: string;
    role?: string | null;
    organization?: string | null;
  }>;
  partnersHeadline: string;
  partners: Array<{ name: string; url?: string | null }>;
};

export type PolicyImportSource = {
  slug: string;
  title: string;
  html: string;
};

export type AssetImportSource = {
  path: string;
  sha1?: string | null;
  remote?: boolean;
};

export type PlannedDocument = {
  publishedId: string;
  draftId: string;
  type: string;
  publish: boolean;
  sourceHash: string;
  sourcePath: string;
  document: Record<string, unknown>;
  issues: string[];
};

export type PlannedAsset = {
  path: string;
  sha1: string | null;
  action: "reuse-or-upload" | "skip-remote";
};

export type ImportPlan = {
  documents: PlannedDocument[];
  assets: PlannedAsset[];
  issues: string[];
};

type MutableDoc = {
  publishedId: string;
  type: string;
  publish: boolean;
  sourcePath: string;
  body: Record<string, unknown>;
  issues: string[];
};

export function planContentImport(input: {
  homepage: HomepageImportSource;
  practices: PracticeSolutionPage[];
  policies: PolicyImportSource[];
  assets?: AssetImportSource[];
}): ImportPlan {
  const issues: string[] = [];
  const documents: MutableDoc[] = [];
  const testimonials = new Map<string, MutableDoc>();
  const partners = new Map<string, MutableDoc>();

  const rememberQuote = (
    quote: { quote: string; author: string; role?: string | null; organization?: string | null },
    sourcePath: string,
  ) => {
    const existing = testimonials.get(quote.quote);
    if (existing) return existing.publishedId;
    const publishedId = contentId("testimonial", quote.quote);
    const doc: MutableDoc = {
      publishedId,
      type: "testimonial",
      publish: false,
      sourcePath,
      issues: ["Questionable or unnamed quote stays a draft."],
      body: {
        quote: quote.quote,
        author: quote.author,
        role: quote.role ?? undefined,
        organization: quote.organization ?? undefined,
      },
    };
    testimonials.set(quote.quote, doc);
    return publishedId;
  };

  const rememberPartner = (partner: { name: string; url?: string | null }) => {
    const existing = partners.get(partner.name);
    if (existing) return existing.publishedId;
    const publishedId = contentId("partner", partner.name);
    partners.set(partner.name, {
      publishedId,
      type: "partner",
      publish: false,
      sourcePath: `partner:${partner.name}`,
      issues: ["Partner stays a draft until an editor confirms the relationship."],
      body: {
        name: partner.name,
        url: partner.url ?? undefined,
      },
    });
    return publishedId;
  };

  const homeTestimonialRefs = input.homepage.testimonials.map((quote) =>
    reference(rememberQuote(quote, "homepage.testimonials")),
  );
  const homePartnerRefs = input.homepage.partners.map((partner) =>
    reference(rememberPartner(partner)),
  );

  const announcementHasPrice = containsPrice(input.homepage.announcement.text);
  documents.push({
    publishedId: SETTINGS_DOCUMENT_ID,
    type: "siteSettings",
    publish: false,
    sourcePath: "homepage.announcement",
    issues: announcementHasPrice
      ? ["Announcement contains a price and stays a draft."]
      : [],
    body: {
      brandName: SITE_NAME,
      defaultTitle: input.homepage.seo.metaTitle ?? SITE_NAME,
      defaultDescription: input.homepage.seo.metaDescription ?? undefined,
      announcementEnabled: input.homepage.announcement.enabled,
      announcementText: input.homepage.announcement.text,
      announcementLabel: input.homepage.announcement.ctaLabel,
      announcementHref: input.homepage.announcement.ctaHref ?? undefined,
      contactEmail: CONTACT_EMAIL,
      contactPhone: CONTACT_PHONE,
      addressLine1: FOOTER_ADDRESS.line1,
      city: FOOTER_ADDRESS.city,
      region: FOOTER_ADDRESS.region,
      postalCode: FOOTER_ADDRESS.postalCode,
    },
  });

  const homeIssues = [
    "Homepage promotions with prices were omitted.",
    "Homepage best sellers were omitted because the snapshot has no stable Convex ids.",
  ];
  if (input.homepage.trustImageUrl?.startsWith("https://")) {
    homeIssues.push("Remote homepage image was not uploaded.");
  }
  documents.push({
    publishedId: HOME_DOCUMENT_ID,
    type: "homePage",
    publish: false,
    sourcePath: "/",
    issues: homeIssues,
    body: {
      title: "Home",
      seo: seo(input.homepage.seo.metaTitle, input.homepage.seo.metaDescription, false),
      sections: [
        hero({
          key: "home-hero",
          eyebrow: SITE_NAME,
          heading: input.homepage.heroHeadline,
          summary: input.homepage.heroDescription,
          primary: linkFromHref("Browse catalog", "/products", homeIssues, "home.hero.primary"),
          secondary: linkFromHref("Contact", "/contact", homeIssues, "home.hero.secondary"),
        }),
        {
          _type: "practiceDirectory",
          _key: stableKey("home-directory"),
          heading: input.homepage.practiceNavHeadline,
          mode: "published",
        },
        benefitsSection(
          "home-audience",
          "Who we supply",
          "audience",
          input.homepage.industrySegments.map((segment) => ({
            title: segment.title,
            href: segment.href,
            source: `home.segment.${segment.title}`,
          })),
          homeIssues,
        ),
        {
          _type: "benefits",
          _key: stableKey("home-stats"),
          heading: input.homepage.trustHeadline,
          variant: "stat",
          items: input.homepage.trustStats.map((stat) => ({
            _key: stableKey(`home.stat.${stat.label}`),
            _type: "object",
            title: stat.label,
            value: stat.value,
            countSource: stat.useLiveProductCount
              ? "products"
              : stat.useLiveBrandCount
                ? "brands"
                : "none",
          })),
        },
        {
          _type: "testimonials",
          _key: stableKey("home-testimonials"),
          heading: input.homepage.testimonialsHeadline,
          items: homeTestimonialRefs,
        },
        {
          _type: "partners",
          _key: stableKey("home-partners"),
          heading: input.homepage.partnersHeadline,
          items: homePartnerRefs,
        },
        faqSection(
          "home-faq",
          "Purchasing questions",
          HOME_FAQS.map((faq) => ({ question: faq.question, answer: faq.answer })),
        ),
      ],
    },
  });

  input.practices.forEach((practice, index) => {
    const nav = input.homepage.practiceNavLinks.find((link) => link.href === `/${practice.slug}`);
    const pageIssues: string[] = [];
    if (practice.heroImageUrl?.startsWith("/")) {
      pageIssues.push(`Local image was not uploaded in dry-run: ${practice.heroImageUrl}`);
    }
    if (practice.productCollections.some((collection) => !collection.products.length)) {
      pageIssues.push("Catalog product cards were omitted. No stable Convex ids were in the snapshot.");
    }
    pageIssues.push("Quote call to action was omitted because the hero already links onward.");
    const quoteRefs = practice.testimonials.map((quote) =>
      reference(rememberQuote(quote, `practice:${practice.slug}`)),
    );
    documents.push({
      publishedId: documentIdForSlug(practice.slug),
      type: "practicePage",
      publish: false,
      sourcePath: `/${practice.slug}`,
      issues: pageIssues,
      body: {
        title: practice.title,
        slug: { _type: "slug", current: practice.slug },
        directoryLabel: nav?.title ?? practice.title,
        directoryIcon: nav?.iconKey ?? undefined,
        directoryOrder: index,
        seo: seo(practice.seoTitle, practice.seoDescription, false),
        sections: [
          hero({
            key: `${practice.slug}-hero`,
            eyebrow: practice.eyebrow,
            heading: practice.headline,
            summary: practice.description,
            primary: linkFromHref(
              practice.primaryCta?.label ?? "Browse catalog",
              practice.primaryCta?.href ?? "/products",
              pageIssues,
              `${practice.slug}.primary`,
            ),
            secondary: linkFromHref(
              practice.secondaryCta?.label ?? "Contact",
              practice.secondaryCta?.href ?? "/contact",
              pageIssues,
              `${practice.slug}.secondary`,
            ),
          }),
          benefitsSection(
            `${practice.slug}-audience`,
            practice.whoItsForHeadline,
            "audience",
            practice.whoItsFor.map((item) => ({
              title: item.text,
              source: `${practice.slug}.who.${item.text}`,
            })),
            pageIssues,
          ),
          benefitsSection(
            `${practice.slug}-benefits`,
            practice.benefitsHeadline,
            "benefit",
            practice.benefits.map((item) => ({
              title: item.title,
              text: item.description,
              source: `${practice.slug}.benefit.${item.title}`,
            })),
            pageIssues,
          ),
          {
            _type: "workflowKit",
            _key: stableKey(`${practice.slug}-kits`),
            heading: practice.kitsHeadline,
            kits: practice.kits.slice(0, 8).map((kit) => ({
              _key: stableKey(`${practice.slug}.kit.${kit.title}`),
              _type: "object",
              title: kit.title,
              description: kit.description,
            })),
          },
          ...practice.productCollections.map((collection) => ({
            _type: "productCollection",
            _key: stableKey(`${practice.slug}.collection.${collection._key}`),
            heading: collection.title,
            mode: "category",
            categorySlug: collection.categorySlug ?? undefined,
          })),
          faqSection(
            `${practice.slug}-faq`,
            practice.faqsHeadline,
            practice.faqs.map((faq) => ({ question: faq.question, answer: faq.answer })),
          ),
          {
            _type: "testimonials",
            _key: stableKey(`${practice.slug}-quotes`),
            heading: practice.testimonialsHeadline,
            items: quoteRefs,
          },
        ],
      },
    });
  });

  for (const policy of input.policies) {
    const transformed = policyHtmlToPortableText(policy.html);
    const policyIssues = transformed.unsupported.map(
      (tag) => `Unsupported HTML tag omitted: ${tag}`,
    );
    documents.push({
      publishedId: documentIdForSlug(policy.slug),
      type: "policyPage",
      publish: false,
      sourcePath: `/${policy.slug}`,
      issues: policyIssues,
      body: {
        title: policy.title,
        slug: { _type: "slug", current: policy.slug },
        seo: seo(policy.title, null, false),
        sections: [
          hero({
            key: `${policy.slug}-hero`,
            heading: policy.title,
            summary: "Imported from the existing policy page for editorial review.",
          }),
          {
            _type: "richText",
            _key: stableKey(`${policy.slug}-body`),
            body: transformed.blocks,
          },
        ],
      },
    });
  }

  documents.push(syntheticDocument());
  documents.unshift(...partners.values());
  documents.unshift(...testimonials.values());

  const assets = (input.assets ?? []).map((asset) => ({
    path: asset.path,
    sha1: asset.sha1 ?? null,
    action: asset.remote ? ("skip-remote" as const) : ("reuse-or-upload" as const),
  }));
  if (input.homepage.trustImageUrl?.startsWith("https://")) {
    assets.push({
      path: input.homepage.trustImageUrl,
      sha1: null,
      action: "skip-remote",
    });
  }

  return {
    documents: documents.map(finishDocument),
    assets,
    issues,
  };
}

function syntheticDocument(): MutableDoc {
  return {
    publishedId: documentIdForSlug(SYNTHETIC_SLUG),
    type: "landingPage",
    publish: true,
    sourcePath: `/${SYNTHETIC_SLUG}`,
    issues: [],
    body: {
      title: "Synthetic editor preview",
      slug: { _type: "slug", current: SYNTHETIC_SLUG },
      seo: seo(
        "Synthetic editor preview",
        "Labeled development fixture. Not a Total Health Supply offer.",
        true,
      ),
      sections: [
        hero({
          key: "synthetic-hero",
          eyebrow: "Development fixture",
          heading: "Synthetic editor preview",
          summary: SYNTHETIC_FAQ_ANSWER,
          primary: {
            _type: "link",
            _key: stableKey("synthetic.primary"),
            label: "Contact",
            destination: "contact",
          },
        }),
        {
          _type: "benefits",
          _key: stableKey("synthetic-benefits"),
          heading: "Editor checks",
          variant: "benefit",
          items: [
            {
              _key: stableKey("synthetic.add"),
              _type: "object",
              title: "Add a section",
              text: "Use this labeled fixture to add a section in Studio.",
              countSource: "none",
            },
            {
              _key: stableKey("synthetic.reorder"),
              _type: "object",
              title: "Reorder sections",
              text: "Use this labeled fixture to reorder sections in Studio.",
              countSource: "none",
            },
            {
              _key: stableKey("synthetic.remove"),
              _type: "object",
              title: "Remove a section",
              text: "Use this labeled fixture to remove a section in Studio.",
              countSource: "none",
            },
          ],
        },
        faqSection("synthetic-faq", "Fixture questions", [
          {
            question: "What is this page?",
            answer: SYNTHETIC_FAQ_ANSWER,
          },
        ]),
      ],
    },
  };
}

function finishDocument(doc: MutableDoc): PlannedDocument {
  const hash = sourceHash(doc.body);
  return {
    publishedId: doc.publishedId,
    draftId: draftIdFor(doc.publishedId),
    type: doc.type,
    publish: doc.publish,
    sourceHash: hash,
    sourcePath: doc.sourcePath,
    issues: doc.issues,
    document: {
      _type: doc.type,
      ...doc.body,
      provenance: {
        _type: "provenance",
        sourcePath: doc.sourcePath,
        sourceHash: hash,
      },
    },
  };
}

function hero(input: {
  key: string;
  eyebrow?: string;
  heading: string;
  summary?: string;
  primary?: Record<string, unknown>;
  secondary?: Record<string, unknown>;
}) {
  return {
    _type: "hero",
    _key: stableKey(input.key),
    eyebrow: input.eyebrow,
    heading: input.heading,
    summary: input.summary,
    primaryLink: input.primary,
    secondaryLink: input.secondary,
  };
}

function benefitsSection(
  key: string,
  heading: string,
  variant: "audience" | "benefit" | "stat",
  items: Array<{ title: string; text?: string; href?: string | null; source: string }>,
  issues: string[],
) {
  return {
    _type: "benefits",
    _key: stableKey(key),
    heading,
    variant,
    items: items.slice(0, 12).map((item) => ({
      _key: stableKey(item.source),
      _type: "object",
      title: item.title,
      text: item.text,
      countSource: "none",
      link: item.href ? linkFromHref(item.title, item.href, issues, item.source) : undefined,
    })),
  };
}

function faqSection(
  key: string,
  heading: string,
  items: Array<{ question: string; answer: string }>,
) {
  return {
    _type: "faq",
    _key: stableKey(key),
    heading,
    items: items.slice(0, 12).map((item) => ({
      _key: stableKey(`${key}.${item.question}`),
      _type: "object",
      question: item.question,
      answer: [textBlock(item.answer, stableKey(`${key}.${item.question}.answer`))],
    })),
  };
}

function textBlock(text: string, key: string) {
  return {
    _type: "block",
    _key: key,
    style: "normal",
    markDefs: [],
    children: [
      {
        _type: "span",
        _key: stableKey(`${key}.span`),
        text,
        marks: [],
      },
    ],
  };
}

function seo(title: string | null | undefined, description: string | null | undefined, noIndex: boolean) {
  return {
    _type: "seo",
    title: title ?? undefined,
    description: description ?? undefined,
    noIndex,
  };
}

function reference(id: string) {
  return {
    _type: "reference",
    _ref: id,
    _key: stableKey(id),
  };
}

function linkFromHref(
  label: string,
  href: string,
  issues: string[],
  source: string,
): Record<string, unknown> | undefined {
  const key = stableKey(source);
  if (href === "/contact") {
    return { _type: "link", _key: key, label, destination: "contact" };
  }
  if (href.startsWith("/products") || href.startsWith("/categories") || href.startsWith("/search") || href.startsWith("/cart")) {
    return { _type: "link", _key: key, label, destination: "shop", shopPath: href };
  }
  if (href.startsWith("https://")) {
    return { _type: "link", _key: key, label, destination: "external", href };
  }
  if (href.startsWith("mailto:")) {
    return { _type: "link", _key: key, label, destination: "email", email: href.slice("mailto:".length) };
  }
  if (href.startsWith("tel:")) {
    return { _type: "link", _key: key, label, destination: "phone", phone: href.slice("tel:".length) };
  }
  if (href.startsWith("/")) {
    const slug = href.slice(1).split(/[?#]/)[0] ?? "";
    if (parseSlug(slug)) {
      return {
        _type: "link",
        _key: key,
        label,
        destination: "page",
        page: { _type: "reference", _ref: documentIdForSlug(slug) },
      };
    }
  }
  issues.push(`${source}: omitted unsupported link ${href}`);
  return undefined;
}

function containsPrice(value: string): boolean {
  return /\$\s?\d/.test(value);
}

export function syntheticPublishedId(): string {
  return documentIdForPath(`/${SYNTHETIC_SLUG}`);
}
