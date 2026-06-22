import { cachePayloadQuery } from "@/lib/payload/cache";
import {
  getDefaultPracticeSolution,
  defaultPracticeSolutionSlugs,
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
import { getProductsByCategoryIds } from "@/lib/payload/queries";

type PracticeSolutionQueryResult = {
  title: string;
  slug: string;
  eyebrow?: string | null;
  headline: string;
  description?: string | null;
  heroImageUrl?: string | null;
  heroImageAlt?: string | null;
  benefitsHeadline?: string | null;
  benefits?: PracticeSolutionPage["benefits"] | null;
  productsHeadline?: string | null;
  productCollections?: Array<{
    _key: string;
    title: string;
    categoryId: string | null;
    categorySlug: string | null;
    products: SolutionProductListItem[];
  }> | null;
  featuredProducts?: SolutionProductListItem[] | null;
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

function mapBenefits(value: unknown): PracticeSolutionPage["benefits"] {
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).flatMap((benefit) => {
    const title = asString(benefit.title);
    const description = asString(benefit.description);
    if (!title || !description) return [];
    return [{ title, description }];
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
    benefitsHeadline: asString(doc.benefitsHeadline),
    benefits: mapBenefits(doc.benefits),
    productsHeadline: asString(doc.productsHeadline),
    productCollections: mapProductCollections(doc.productCollections),
    featuredProducts: mapProductRelationships(doc.featuredProducts),
    testimonialsHeadline: asString(doc.testimonialsHeadline),
    testimonials: mapTestimonials(doc.testimonials),
    seoTitle: asString(seo.metaTitle),
    seoDescription: asString(seo.metaDescription),
  };
}

async function hydrateCollectionProducts(
  collections: PracticeSolutionPage["productCollections"],
): Promise<PracticeSolutionPage["productCollections"]> {
  const categoryIds = collections
    .map((collection) => collection.categoryId)
    .filter((id): id is string => Boolean(id));

  if (categoryIds.length === 0) return collections;

  const categoryProducts = await getProductsByCategoryIds(categoryIds);

  return collections.map((collection) => {
    if (collection.products.length > 0 || !collection.categoryId) {
      return collection;
    }

    const products = categoryProducts.filter((product) =>
      product.categoryIds?.includes(collection.categoryId!),
    );

    return { ...collection, products };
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
    benefitsHeadline: cms.benefitsHeadline ?? fallback.benefitsHeadline,
    benefits: cms.benefits?.length ? cms.benefits : fallback.benefits,
    productsHeadline: cms.productsHeadline ?? fallback.productsHeadline,
    productCollections:
      cms.productCollections?.length
        ? cms.productCollections
        : fallback.productCollections,
    products,
    testimonialsHeadline:
      cms.testimonialsHeadline ?? fallback.testimonialsHeadline,
    testimonials:
      cms.testimonials?.length ? cms.testimonials : fallback.testimonials,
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
      seoTitle: cms.seoTitle,
      seoDescription: cms.seoDescription,
    };
  } else if (cms) {
    page = {
      title: cms.title,
      slug: cms.slug,
      eyebrow: cms.eyebrow ?? "",
      headline: cms.headline,
      description: cms.description ?? "",
      heroImageUrl: cms.heroImageUrl ?? null,
      heroImageAlt: cms.heroImageAlt ?? null,
      benefitsHeadline: cms.benefitsHeadline ?? "Key benefits",
      benefits: cms.benefits ?? [],
      productsHeadline: cms.productsHeadline ?? "Our products",
      productCollections: cms.productCollections ?? [],
      products: dedupeProducts(cms.featuredProducts ?? []),
      testimonialsHeadline:
        cms.testimonialsHeadline ?? "What our healthcare partners say",
      testimonials: cms.testimonials ?? [],
      seoTitle: cms.seoTitle,
      seoDescription: cms.seoDescription,
    };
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
