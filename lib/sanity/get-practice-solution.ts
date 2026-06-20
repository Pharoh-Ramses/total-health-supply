import {
  getDefaultPracticeSolution,
  defaultPracticeSolutionSlugs,
} from "@/lib/sanity/practice-solution-defaults";
import type { PracticeSolutionPage } from "@/lib/sanity/practice-solution-types";
import type { SolutionProductListItem } from "@/lib/sanity/types";
import {
  practiceSolutionBySlugQuery,
  practiceSolutionNavQuery,
  productsByCategoryIdsQuery,
} from "@/lib/sanity/queries";
import { client } from "@/sanity/lib/client";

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

async function hydrateCollectionProducts(
  collections: PracticeSolutionPage["productCollections"],
): Promise<PracticeSolutionPage["productCollections"]> {
  const categoryIds = collections
    .map((collection) => collection.categoryId)
    .filter((id): id is string => Boolean(id));

  if (categoryIds.length === 0) return collections;

  const categoryProducts = await client.fetch<SolutionProductListItem[]>(
    productsByCategoryIdsQuery,
    { categoryIds },
  );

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

  const cms = await client.fetch<PracticeSolutionQueryResult | null>(
    practiceSolutionBySlugQuery,
    { slug },
  );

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

export async function getPracticeSolutionNav(): Promise<
  Array<{ title: string; slug: string }>
> {
  const cmsNav = await client.fetch<Array<{ title: string; slug: string }>>(
    practiceSolutionNavQuery,
  );

  if (cmsNav.length > 0) return cmsNav;

  return defaultPracticeSolutionSlugs.map((slug) => {
    const page = getDefaultPracticeSolution(slug)!;
    return { title: page.title, slug: page.slug };
  });
}

export function isKnownPracticeSolutionSlug(slug: string): boolean {
  return defaultPracticeSolutionSlugs.includes(slug);
}
