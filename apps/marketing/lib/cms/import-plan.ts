import { policyHtmlToPortableText } from "@/lib/cms/html-policy";
import {
  contentId,
  documentIdForPath,
  documentIdForSlug,
  draftIdFor,
  publishedIdFor,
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
  trustImageAlt?: string | null;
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

export type ImageCrop = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

export type ImageHotspot = {
  x: number;
  y: number;
  height: number;
  width: number;
};

export type AssetImportSource = {
  path: string;
  sha1?: string | null;
  remote?: boolean;
  alt?: string | null;
  assetId?: string | null;
  crop?: ImageCrop | null;
  hotspot?: ImageHotspot | null;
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

export type PlannedImageTarget = {
  publishedId: string;
  sectionKey: string;
  alt: string | null;
  crop?: ImageCrop;
  hotspot?: ImageHotspot;
};

export type PlannedAsset = {
  path: string;
  sha1: string | null;
  alt: string | null;
  action: "reuse-or-upload" | "skip-remote";
  assetId?: string;
  crop?: ImageCrop;
  hotspot?: ImageHotspot;
  targets: PlannedImageTarget[];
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

type ImportTarget = {
  type: string;
  publish: boolean;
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
  const targets = new Map<string, ImportTarget>();
  const assetsByPath = new Map((input.assets ?? []).map((asset) => [asset.path, asset]));
  const imageTargets: Array<PlannedImageTarget & { path: string }> = [];
  const register = (publishedId: string, type: string, publish: boolean) => {
    targets.set(publishedId, { type, publish });
  };
  register(SETTINGS_DOCUMENT_ID, "siteSettings", false);
  register(HOME_DOCUMENT_ID, "homePage", false);
  for (const practice of input.practices) {
    register(documentIdForSlug(practice.slug), "practicePage", false);
  }
  for (const policy of input.policies) {
    register(documentIdForSlug(policy.slug), "policyPage", false);
  }
  register(documentIdForSlug(SYNTHETIC_SLUG), "landingPage", true);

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
    register(publishedId, "testimonial", false);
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
    register(publishedId, "partner", false);
    return publishedId;
  };

  const homeTestimonialRefs = input.homepage.testimonials.map((quote) =>
    reference(rememberQuote(quote, "homepage.testimonials"), targets),
  );
  const homePartnerRefs = input.homepage.partners.map((partner) =>
    reference(rememberPartner(partner), targets),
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
          primary: linkFromHref("Become a member", "/sign-up", homeIssues, "home.hero.primary", targets),
          secondary: linkFromHref("Browse catalog", "/products", homeIssues, "home.hero.secondary", targets),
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
          targets,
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
          _type: "intakeForm",
          _key: stableKey("home-individual-inquiry"),
          formKind: "individual",
          heading: "Individual looking to buy supplies?",
          intro:
            "Patients and caregivers can reach our team directly to ask about self-pay supplies or start an insurance benefits review.",
          highlights: [
            "Self-pay options for home and personal medical supplies",
            "Insurance benefits review inquiries routed to our support team",
            "Direct follow-up from our Irvine customer care desk",
          ],
          layout: "split",
          campaign: "homepage-individual",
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
    const heroAsset = practice.heroImageUrl ? assetsByPath.get(practice.heroImageUrl) : undefined;
    const heroImage = heroAsset?.assetId
      ? importImageReference({
          assetId: heroAsset.assetId,
          alt: practice.heroImageAlt ?? heroAsset.alt,
          crop: heroAsset.crop,
          hotspot: heroAsset.hotspot,
        })
      : undefined;
    if (practice.heroImageUrl?.startsWith("/") && !heroImage) {
      pageIssues.push(`Local image was not uploaded in dry-run: ${practice.heroImageUrl}`);
    }
    if (heroImage && !textOrNull(practice.heroImageAlt ?? heroAsset?.alt)) {
      pageIssues.push("Imported image has no alt text.");
    }
    if (practice.heroImageUrl?.startsWith("/")) {
      const crop = finiteCrop(heroAsset?.crop);
      const hotspot = finiteHotspot(heroAsset?.hotspot);
      if (heroAsset?.crop && !crop) pageIssues.push("Image crop was omitted because it was incomplete.");
      if (heroAsset?.hotspot && !hotspot) {
        pageIssues.push("Image hotspot was omitted because it was incomplete.");
      }
      imageTargets.push({
        path: practice.heroImageUrl,
        publishedId: documentIdForSlug(practice.slug),
        sectionKey: stableKey(`${practice.slug}-hero`),
        alt: textOrNull(practice.heroImageAlt ?? heroAsset?.alt),
        ...(crop ? { crop } : {}),
        ...(hotspot ? { hotspot } : {}),
      });
    }
    if (practice.productCollections.some((collection) => !collection.products.length)) {
      pageIssues.push("Catalog product cards were omitted. No stable Convex ids were in the snapshot.");
    }
    pageIssues.push("Quote call to action was omitted because the hero already links onward.");
    const directoryLabel = textOrNull(nav?.title) ?? practice.title;
    const quoteRefs = practice.testimonials.map((quote) =>
      reference(rememberQuote(quote, `practice:${practice.slug}`), targets),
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
        directoryLabel,
        directoryIcon: nav?.iconKey ?? undefined,
        directoryOrder: index,
        seo: seo(practice.seoTitle, practice.seoDescription, false),
        sections: [
          hero({
            key: `${practice.slug}-hero`,
            eyebrow: practice.eyebrow,
            heading: practice.headline,
            summary: practice.description,
            image: heroImage,
            primary: linkFromHref(
              practice.primaryCta?.label ?? "Browse catalog",
              practice.primaryCta?.href ?? "/products",
              pageIssues,
              `${practice.slug}.primary`,
              targets,
            ),
            secondary: linkFromHref(
              practice.secondaryCta?.label ?? "Contact",
              practice.secondaryCta?.href ?? "/contact",
              pageIssues,
              `${practice.slug}.secondary`,
              targets,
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
            targets,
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
            targets,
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
          {
            _type: "intakeForm",
            _key: stableKey(`practice.${practice.slug}.quote-form`),
            formKind: "quote",
            heading: "Request pricing for your practice",
            intro:
              "List the supplies you order and the quantities you need. Our sales team will reply with pricing.",
            practiceContext: directoryLabel,
          },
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
          ...(policy.slug === "credit-program-terms-and-conditions"
            ? [
                {
                  _type: "intakeForm",
                  _key: stableKey(`${policy.slug}-credit-application`),
                  formKind: "credit_application",
                  heading: "Apply for business credit",
                  intro:
                    "Submit your business details and references. Our credit team reviews each application and follows up with next steps.",
                },
              ]
            : []),
        ],
      },
    });
  }

  documents.push(syntheticDocument());
  documents.unshift(...partners.values());
  documents.unshift(...testimonials.values());

  const assets = plannedAssets(input.assets ?? [], imageTargets);
  if (
    input.homepage.trustImageUrl?.startsWith("https://") &&
    !assets.some((asset) => asset.path === input.homepage.trustImageUrl)
  ) {
    assets.push({
      path: input.homepage.trustImageUrl,
      sha1: null,
      alt: textOrNull(input.homepage.trustImageAlt),
      action: "skip-remote",
      targets: [],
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
  image?: Record<string, unknown>;
  primary?: Record<string, unknown>;
  secondary?: Record<string, unknown>;
}) {
  return {
    _type: "hero",
    _key: stableKey(input.key),
    eyebrow: input.eyebrow,
    heading: input.heading,
    summary: input.summary,
    ...(input.image ? { image: input.image } : {}),
    primaryLink: input.primary,
    secondaryLink: input.secondary,
  };
}

export function importImageReference(input: {
  assetId: string;
  alt?: string | null;
  crop?: ImageCrop | null;
  hotspot?: ImageHotspot | null;
}): Record<string, unknown> {
  const crop = finiteCrop(input.crop);
  const hotspot = finiteHotspot(input.hotspot);
  const alt = textOrNull(input.alt);
  return {
    _type: "image",
    ...(alt ? { alt } : {}),
    asset: { _type: "reference", _ref: input.assetId },
    ...(crop ? { crop: { _type: "sanity.imageCrop", ...crop } } : {}),
    ...(hotspot ? { hotspot: { _type: "sanity.imageHotspot", ...hotspot } } : {}),
  };
}

function plannedAssets(
  sources: AssetImportSource[],
  targets: Array<PlannedImageTarget & { path: string }>,
): PlannedAsset[] {
  const assets = sources.map((asset) =>
    plannedAsset(asset, targets.filter((target) => target.path === asset.path)),
  );
  for (const target of targets) {
    if (assets.some((asset) => asset.path === target.path)) continue;
    assets.push(
      plannedAsset(
        { path: target.path, alt: target.alt, crop: target.crop, hotspot: target.hotspot },
        [target],
      ),
    );
  }
  return assets;
}

function plannedAsset(
  asset: AssetImportSource,
  targets: Array<PlannedImageTarget & { path: string }>,
): PlannedAsset {
  const crop = finiteCrop(asset.crop);
  const hotspot = finiteHotspot(asset.hotspot);
  const remote = asset.remote === true || asset.path.startsWith("https://");
  return {
    path: asset.path,
    sha1: asset.sha1 ?? null,
    alt: textOrNull(asset.alt) ?? targets.find((target) => target.alt)?.alt ?? null,
    action: remote ? "skip-remote" : "reuse-or-upload",
    ...(asset.assetId ? { assetId: asset.assetId } : {}),
    ...(crop ? { crop } : {}),
    ...(hotspot ? { hotspot } : {}),
    targets: targets.map((target) => ({
      publishedId: target.publishedId,
      sectionKey: target.sectionKey,
      alt: target.alt,
      ...(target.crop ? { crop: target.crop } : {}),
      ...(target.hotspot ? { hotspot: target.hotspot } : {}),
    })),
  };
}

function finiteCrop(value: ImageCrop | null | undefined): ImageCrop | null {
  if (!value) return null;
  if (![value.top, value.bottom, value.left, value.right].every(finiteNumber)) return null;
  return { top: value.top, bottom: value.bottom, left: value.left, right: value.right };
}

function finiteHotspot(value: ImageHotspot | null | undefined): ImageHotspot | null {
  if (!value) return null;
  if (![value.x, value.y, value.height, value.width].every(finiteNumber)) return null;
  return { x: value.x, y: value.y, height: value.height, width: value.width };
}

function finiteNumber(value: number): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

function textOrNull(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function benefitsSection(
  key: string,
  heading: string,
  variant: "audience" | "benefit" | "stat",
  items: Array<{ title: string; text?: string; href?: string | null; source: string }>,
  issues: string[],
  targets: Map<string, ImportTarget>,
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
      link: item.href ? linkFromHref(item.title, item.href, issues, item.source, targets) : undefined,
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

function reference(id: string, targets: Map<string, ImportTarget>): Record<string, unknown> {
  const publishedId = publishedIdFor(id);
  const target = targets.get(publishedId);
  if (!target) throw new Error(`Import reference has no planned document: ${publishedId}`);
  return plannedReference(publishedId, target, stableKey(publishedId));
}

function plannedReference(
  publishedId: string,
  target: ImportTarget,
  key?: string,
): Record<string, unknown> {
  return {
    _type: "reference",
    _ref: publishedId,
    ...(key ? { _key: key } : {}),
    ...(target.publish
      ? {}
      : {
          _weak: true,
          _strengthenOnPublish: { type: target.type },
        }),
  };
}

function linkFromHref(
  label: string,
  href: string,
  issues: string[],
  source: string,
  targets: Map<string, ImportTarget>,
): Record<string, unknown> | undefined {
  const key = stableKey(source);
  if (href === "/contact") {
    return { _type: "link", _key: key, label, destination: "contact" };
  }
  if (href === "/request-a-quote") {
    return { _type: "link", _key: key, label, destination: "quote" };
  }
  if (href === "/individual-supplies") {
    return { _type: "link", _key: key, label, destination: "individual" };
  }
  if (href === "/credit-application") {
    return { _type: "link", _key: key, label, destination: "creditApplication" };
  }
  if (href.startsWith("/products") || href.startsWith("/categories") || href.startsWith("/search") || href.startsWith("/cart") || href === "/sign-up") {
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
      const publishedId = documentIdForSlug(slug);
      const target = targets.get(publishedId);
      if (!target) {
        issues.push(`${source}: omitted unknown link target ${publishedId}`);
        return undefined;
      }
      return {
        _type: "link",
        _key: key,
        label,
        destination: "page",
        page: plannedReference(publishedId, target),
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
