import "server-only";

import {
  getDefaultPracticeSolution,
  defaultPracticeSolutionSlugs,
} from "@/lib/cms/practice-solution-defaults";
import type { PracticeSolutionPage } from "@/lib/cms/practice-solution-types";
import type { SolutionProductListItem } from "@/lib/cms/types";
import {
  getPracticeSolutionBySlug,
  getPracticeSolutionNav as getPracticeSolutionNavItems,
  getProductsByCategoryIds,
} from "@/lib/cms/queries";
import {
  mapSolutionProductListItem,
} from "@/lib/cms/mappers";
import type { Media, PracticeSolution, Product } from "@/payload-types";

function mediaUrl(media: string | number | Media | null | undefined): string | null {
  if (!media || typeof media === "string" || typeof media === "number") return null;
  return media.url ?? null;
}

function mediaAlt(media: string | number | Media | null | undefined): string | null {
  if (!media || typeof media === "string" || typeof media === "number") return null;
  return media.alt ?? null;
}

function mapSolutionProduct(
  product: string | number | Product,
): SolutionProductListItem | null {
  if (typeof product === "string" || typeof product === "number") return null;
  return mapSolutionProductListItem(product);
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

function mapCmsSolution(cms: PracticeSolution): PracticeSolutionPage & {
  seoTitle?: string | null;
  seoDescription?: string | null;
} {
  const productCollections =
    cms.productCollections?.map((collection, index) => ({
      _key: `collection-${index}`,
      title: collection.title,
      categoryId:
        collection.category &&
        typeof collection.category !== "string" &&
        typeof collection.category !== "number"
          ? String(collection.category.id)
          : null,
      categorySlug:
        collection.category &&
        typeof collection.category !== "string" &&
        typeof collection.category !== "number"
          ? collection.category.slug
          : null,
      products:
        collection.products
          ?.map((product) => mapSolutionProduct(product))
          .filter((product): product is SolutionProductListItem => product != null) ??
        [],
    })) ?? [];

  const featuredProducts =
    cms.featuredProducts
      ?.map((product) => mapSolutionProduct(product))
      .filter((product): product is SolutionProductListItem => product != null) ??
    [];

  return {
    title: cms.title,
    slug: cms.slug,
    eyebrow: cms.eyebrow ?? "",
    headline: cms.headline,
    description: cms.description ?? "",
    heroImageUrl: mediaUrl(cms.heroImage),
    heroImageAlt:
      mediaAlt(cms.heroImage) ?? cms.title,
    benefitsHeadline: cms.benefitsHeadline ?? "Key benefits",
    benefits: (cms.benefits ?? []).map((benefit) => ({
      title: benefit.title,
      description: benefit.description ?? "",
    })),
    productsHeadline: cms.productsHeadline ?? "Our products",
    productCollections,
    products: dedupeProducts(featuredProducts),
    testimonialsHeadline:
      cms.testimonialsHeadline ?? "What our healthcare partners say",
    testimonials: (cms.testimonials ?? []).map((testimonial) => ({
      quote: testimonial.quote,
      author: testimonial.author,
      role: testimonial.role ?? undefined,
      organization: testimonial.organization ?? undefined,
    })),
    seoTitle: cms.seo?.metaTitle ?? null,
    seoDescription: cms.seo?.metaDescription ?? null,
  };
}

function mergeSolution(
  cms: ReturnType<typeof mapCmsSolution>,
  fallback: PracticeSolutionPage,
): PracticeSolutionPage {
  const collectionProducts = cms.productCollections.flatMap(
    (collection) => collection.products ?? [],
  );
  const featuredProducts = cms.products;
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
  const cmsDoc = (await getPracticeSolutionBySlug(slug)) as PracticeSolution | null;

  if (!cmsDoc && !fallback) return null;

  let page: PracticeSolutionPage & {
    seoTitle?: string | null;
    seoDescription?: string | null;
  };

  if (cmsDoc && fallback) {
    const cms = mapCmsSolution(cmsDoc);
    page = {
      ...mergeSolution(cms, fallback),
      seoTitle: cms.seoTitle,
      seoDescription: cms.seoDescription,
    };
  } else if (cmsDoc) {
    page = mapCmsSolution(cmsDoc);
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
  const cmsNav = await getPracticeSolutionNavItems();

  if (cmsNav.length > 0) return cmsNav;

  return defaultPracticeSolutionSlugs.map((slug) => {
    const page = getDefaultPracticeSolution(slug)!;
    return { title: page.title, slug: page.slug };
  });
}

export function isKnownPracticeSolutionSlug(slug: string): boolean {
  return defaultPracticeSolutionSlugs.includes(slug);
}
