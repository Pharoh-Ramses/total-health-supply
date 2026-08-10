import { cachePayloadQuery } from "@/lib/payload/cache";
import {
  getDefaultPracticeSolution,
  defaultPracticeSolutionSlugs,
  PRACTICE_SOLUTION_HEADLINES,
} from "@/lib/payload/practice-solution-defaults";
import type { PracticeSolutionPage } from "@/lib/payload/practice-solution-types";
import type { SolutionProductListItem } from "@/lib/payload/types";
import { getPayloadClient } from "@/lib/payload/client";
import {
  asString,
  getMediaAlt,
  getMediaUrl,
  getRelationId,
  mapSolutionProduct,
} from "@/lib/payload/mappers";
import {
  getCategoryIdMapBySlugs,
  getProductsByCategoryIds,
} from "@/lib/payload/queries";

type PracticeSolutionQueryResult = {
  title: string;
  slug: string;
  eyebrow?: string | null;
  headline: string;
  description?: string | null;
  heroImageUrl?: string | null;
  heroImageAlt?: string | null;
  primaryCta?: PracticeSolutionPage["primaryCta"];
  secondaryCta?: PracticeSolutionPage["secondaryCta"];
  whoItsForHeadline?: string | null;
  whoItsFor?: PracticeSolutionPage["whoItsFor"] | null;
  benefitsHeadline?: string | null;
  benefits?: PracticeSolutionPage["benefits"] | null;
  kitsHeadline?: string | null;
  kits?: PracticeSolutionPage["kits"] | null;
  productsHeadline?: string | null;
  productCollections?: Array<{
    _key: string;
    title: string;
    categoryId: string | null;
    categorySlug: string | null;
    products: SolutionProductListItem[];
  }> | null;
  featuredProducts?: SolutionProductListItem[] | null;
  faqsHeadline?: string | null;
  faqs?: PracticeSolutionPage["faqs"] | null;
  testimonialsHeadline?: string | null;
  testimonials?: PracticeSolutionPage["testimonials"] | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
};

type AnyRecord = Record<string, unknown>;

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dedupeProducts(
  products: SolutionProductListItem[],
): SolutionProductListItem[] {
  const seen = new Set<string>();
  return products.filter((product) => {
    if (seen.has(product._id)) return false;
    seen.add(product._id);
    return true;
  });
}

function mapCta(value: unknown): PracticeSolutionPage["primaryCta"] {
  if (!isRecord(value)) return null;
  const label = asString(value.label);
  const href = asString(value.href);
  if (!label || !href) return null;
  return { label, href };
}

function mapWhoItsFor(value: unknown): PracticeSolutionPage["whoItsFor"] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((item) => {
    const text = asString(item.text);
    if (!text) return [];
    return [{ id: asString(item.id), text }];
  });
}

function mapBenefits(value: unknown): PracticeSolutionPage["benefits"] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((benefit) => {
    const title = asString(benefit.title);
    const description = asString(benefit.description);
    if (!title || !description) return [];
    return [{ title, description }];
  });
}

function mapKits(value: unknown): PracticeSolutionPage["kits"] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((kit) => {
    const title = asString(kit.title);
    if (!title) return [];

    return [
      {
        id: asString(kit.id),
        title,
        description: asString(kit.description) ?? "",
        products: mapProductRelationships(kit.products),
      },
    ];
  });
}

function mapFaqs(value: unknown): PracticeSolutionPage["faqs"] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((faq) => {
    const question = asString(faq.question)?.trim() || null;
    const answer = asString(faq.answer)?.trim() || null;
    if (!question || !answer) return [];
    return [{ id: asString(faq.id), question, answer }];
  });
}

function mapTestimonials(value: unknown): PracticeSolutionPage["testimonials"] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((testimonial) => {
    const quote = asString(testimonial.quote);
    const author = asString(testimonial.author);
    if (!quote || !author) return [];

    return [
      {
        quote,
        author,
        role: asString(testimonial.role),
        organization: asString(testimonial.organization),
      },
    ];
  });
}

function mapProductRelationships(value: unknown): SolutionProductListItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map(mapSolutionProduct);
}

function mapCategorySlug(value: unknown): string | null {
  return isRecord(value) ? asString(value.slug) : null;
}

function mapProductCollections(
  value: unknown,
): NonNullable<PracticeSolutionQueryResult["productCollections"]> {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((collection, index) => {
    const title = asString(collection.title);
    if (!title) return [];

    return [
      {
        _key:
          asString(collection.key) ??
          asString(collection.id) ??
          `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${index}`,
        title,
        categoryId: getRelationId(collection.category),
        categorySlug: mapCategorySlug(collection.category),
        products: mapProductRelationships(collection.products),
      },
    ];
  });
}

function mapPracticeSolutionDoc(doc: unknown): PracticeSolutionQueryResult | null {
  if (!isRecord(doc)) return null;

  const title = asString(doc.title);
  const slug = asString(doc.slug);
  const headline = asString(doc.headline);

  if (!title || !slug || !headline) return null;

  const seo = isRecord(doc.seo) ? doc.seo : {};

  return {
    title,
    slug,
    eyebrow: asString(doc.eyebrow),
    headline,
    description: asString(doc.description),
    heroImageUrl: getMediaUrl(doc.heroImage),
    heroImageAlt: getMediaAlt(doc.heroImage) ?? title,
    primaryCta: mapCta(doc.primaryCta),
    secondaryCta: mapCta(doc.secondaryCta),
    whoItsForHeadline: asString(doc.whoItsForHeadline),
    whoItsFor: mapWhoItsFor(doc.whoItsFor),
    benefitsHeadline: asString(doc.benefitsHeadline),
    benefits: mapBenefits(doc.benefits),
    kitsHeadline: asString(doc.kitsHeadline),
    kits: mapKits(doc.kits),
    productsHeadline: asString(doc.productsHeadline),
    productCollections: mapProductCollections(doc.productCollections),
    featuredProducts: mapProductRelationships(doc.featuredProducts),
    faqsHeadline: asString(doc.faqsHeadline),
    faqs: mapFaqs(doc.faqs),
    testimonialsHeadline: asString(doc.testimonialsHeadline),
    testimonials: mapTestimonials(doc.testimonials),
    seoTitle: asString(seo.metaTitle),
    seoDescription: asString(seo.metaDescription),
  };
}

function mergeProductCollections(
  cmsCollections: PracticeSolutionPage["productCollections"] | null | undefined,
  fallbackCollections: PracticeSolutionPage["productCollections"],
): PracticeSolutionPage["productCollections"] {
  if (!cmsCollections?.length) return fallbackCollections;

  const fallbackByKey = new Map(
    fallbackCollections.map((collection) => [collection._key, collection]),
  );

  return cmsCollections.map((collection) => {
    const fallback = fallbackByKey.get(collection._key);
    return {
      ...collection,
      categoryId: collection.categoryId ?? fallback?.categoryId ?? null,
      categorySlug: collection.categorySlug ?? fallback?.categorySlug ?? null,
      products:
        collection.products.length > 0
          ? collection.products
          : (fallback?.products ?? []),
    };
  });
}

const PRODUCTS_PER_COLLECTION = 12;

async function hydrateCollectionProducts(
  collections: PracticeSolutionPage["productCollections"],
): Promise<PracticeSolutionPage["productCollections"]> {
  const slugsNeedingIds = collections
    .filter((collection) => !collection.categoryId && collection.categorySlug)
    .map((collection) => collection.categorySlug!)
    .filter(Boolean);

  const slugToId =
    slugsNeedingIds.length > 0
      ? await getCategoryIdMapBySlugs(slugsNeedingIds)
      : {};

  const resolved = collections.map((collection) => {
    if (collection.categoryId || !collection.categorySlug) return collection;
    const categoryId = slugToId[collection.categorySlug] ?? null;
    return categoryId
      ? { ...collection, categoryId }
      : collection;
  });

  const categoryIds = [
    ...new Set(
      resolved
        .filter((collection) => collection.products.length === 0)
        .map((collection) => collection.categoryId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  if (categoryIds.length === 0) return resolved;

  // Fetch per category so each collection chip gets products (a shared
  // multi-category query is title-sorted and can starve later categories).
  const productsByCategoryId = new Map<
    string,
    Awaited<ReturnType<typeof getProductsByCategoryIds>>
  >();

  await Promise.all(
    categoryIds.map(async (categoryId) => {
      const products = await getProductsByCategoryIds(
        [categoryId],
        PRODUCTS_PER_COLLECTION,
      );
      productsByCategoryId.set(categoryId, products);
    }),
  );

  return resolved.map((collection) => {
    if (collection.products.length > 0 || !collection.categoryId) {
      return collection;
    }

    return {
      ...collection,
      products: productsByCategoryId.get(collection.categoryId) ?? [],
    };
  });
}

function mergeSolution(
  cms: PracticeSolutionQueryResult,
  fallback: PracticeSolutionPage,
): PracticeSolutionPage {
  const collectionProducts = (cms.productCollections ?? []).flatMap(
    (collection) => collection.products ?? [],
  );
  const featuredProducts = cms.featuredProducts ?? [];
  const products =
    featuredProducts.length > 0
      ? dedupeProducts(featuredProducts)
      : dedupeProducts([...collectionProducts, ...fallback.products]);

  return {
    title: cms.title ?? fallback.title,
    slug: cms.slug ?? fallback.slug,
    eyebrow: cms.eyebrow ?? fallback.eyebrow,
    headline: cms.headline ?? fallback.headline,
    description: cms.description ?? fallback.description,
    heroImageUrl: cms.heroImageUrl ?? fallback.heroImageUrl,
    heroImageAlt: cms.heroImageAlt ?? fallback.heroImageAlt,
    primaryCta: cms.primaryCta ?? fallback.primaryCta,
    secondaryCta: cms.secondaryCta ?? fallback.secondaryCta,
    whoItsForHeadline: cms.whoItsForHeadline ?? fallback.whoItsForHeadline,
    whoItsFor: cms.whoItsFor?.length ? cms.whoItsFor : fallback.whoItsFor,
    benefitsHeadline: cms.benefitsHeadline ?? fallback.benefitsHeadline,
    benefits: cms.benefits?.length ? cms.benefits : fallback.benefits,
    kitsHeadline: cms.kitsHeadline ?? fallback.kitsHeadline,
    kits: cms.kits?.length ? cms.kits : fallback.kits,
    productsHeadline: cms.productsHeadline ?? fallback.productsHeadline,
    productCollections: mergeProductCollections(
      cms.productCollections,
      fallback.productCollections,
    ),
    products,
    faqsHeadline: cms.faqsHeadline ?? fallback.faqsHeadline,
    faqs: cms.faqs?.length ? cms.faqs : fallback.faqs,
    testimonialsHeadline:
      cms.testimonialsHeadline ?? fallback.testimonialsHeadline,
    testimonials:
      cms.testimonials?.length ? cms.testimonials : fallback.testimonials,
  };
}

function emptyCmsPage(
  cms: PracticeSolutionQueryResult,
): PracticeSolutionPage & {
  seoTitle?: string | null;
  seoDescription?: string | null;
} {
  return {
    title: cms.title,
    slug: cms.slug,
    eyebrow: cms.eyebrow ?? "",
    headline: cms.headline,
    description: cms.description ?? "",
    heroImageUrl: cms.heroImageUrl ?? null,
    heroImageAlt: cms.heroImageAlt ?? null,
    primaryCta: cms.primaryCta ?? null,
    secondaryCta: cms.secondaryCta ?? null,
    whoItsForHeadline:
      cms.whoItsForHeadline ?? PRACTICE_SOLUTION_HEADLINES.whoItsFor,
    whoItsFor: cms.whoItsFor ?? [],
    benefitsHeadline:
      cms.benefitsHeadline ?? PRACTICE_SOLUTION_HEADLINES.benefits,
    benefits: cms.benefits ?? [],
    kitsHeadline: cms.kitsHeadline ?? PRACTICE_SOLUTION_HEADLINES.kits,
    kits: cms.kits ?? [],
    productsHeadline:
      cms.productsHeadline ?? PRACTICE_SOLUTION_HEADLINES.products,
    productCollections: cms.productCollections ?? [],
    products: dedupeProducts(cms.featuredProducts ?? []),
    faqsHeadline: cms.faqsHeadline ?? PRACTICE_SOLUTION_HEADLINES.faqs,
    faqs: cms.faqs ?? [],
    testimonialsHeadline:
      cms.testimonialsHeadline ?? PRACTICE_SOLUTION_HEADLINES.testimonials,
    testimonials: cms.testimonials ?? [],
    seoTitle: cms.seoTitle,
    seoDescription: cms.seoDescription,
  };
}

export async function getPracticeSolution(
  slug: string,
): Promise<(PracticeSolutionPage & { seoTitle?: string | null; seoDescription?: string | null }) | null> {
  const fallback = getDefaultPracticeSolution(slug);
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "practice-solutions",
    depth: 2,
    limit: 1,
    where: { slug: { equals: slug } },
  });
  const cms = mapPracticeSolutionDoc(result.docs[0]);

  if (!cms && !fallback) return null;

  let page: PracticeSolutionPage & {
    seoTitle?: string | null;
    seoDescription?: string | null;
  };

  if (cms && fallback) {
    page = {
      ...mergeSolution(cms, fallback),
      seoTitle: cms.seoTitle ?? fallback.seoTitle,
      seoDescription: cms.seoDescription ?? fallback.seoDescription,
    };
  } else if (cms) {
    page = emptyCmsPage(cms);
  } else {
    page = fallback!;
  }

  page.productCollections = await hydrateCollectionProducts(
    page.productCollections,
  );

  if (page.products.length === 0) {
    page.products = dedupeProducts(
      page.productCollections.flatMap((collection) => collection.products),
    );
  }

  return page;
}

function getDefaultPracticeSolutionNav(): Array<{ title: string; slug: string }> {
  return defaultPracticeSolutionSlugs.map((slug) => {
    const page = getDefaultPracticeSolution(slug)!;
    return { title: page.title, slug: page.slug };
  });
}

export const getPracticeSolutionNav = cachePayloadQuery(
  async (): Promise<Array<{ title: string; slug: string }>> => {
    try {
      const payload = await getPayloadClient();
      const result = await payload.find({
        collection: "practice-solutions",
        depth: 0,
        limit: 100,
        overrideAccess: true,
        pagination: false,
        select: {
          title: true,
          slug: true,
        },
        sort: ["sortOrder", "title"],
        where: { slug: { exists: true } },
      });

      const cmsNav = result.docs.filter(isRecord).flatMap((doc) => {
        const title = asString(doc.title);
        const slug = asString(doc.slug);
        return title && slug ? [{ title, slug }] : [];
      });

      if (cmsNav.length > 0) return cmsNav;
    } catch {
      // Payload tables may not exist before the first migration/seed in greenfield environments.
    }

    return getDefaultPracticeSolutionNav();
  },
  ["practice-solution-nav"],
  {
    revalidate: 3600,
    tags: ["payload", "practice-solutions"],
  },
);

export function isKnownPracticeSolutionSlug(slug: string): boolean {
  return defaultPracticeSolutionSlugs.includes(slug);
}
