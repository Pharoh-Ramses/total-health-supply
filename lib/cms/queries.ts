import type { CatalogSort } from "@/lib/catalog-params";
import "server-only";

import type { Where } from "payload";

import { getPayloadClient } from "@/lib/cms/get-payload";
import {
  mapBrandItem,
  mapCategoryItem,
  mapProductDetail,
  mapProductListItem,
  mapSolutionProductListItem,
  scoreSearchResult,
} from "@/lib/cms/mappers";
import type {
  BrandItem,
  CategoryItem,
  ProductDetail,
  ProductListItem,
  SearchResult,
  SolutionProductListItem,
} from "@/lib/cms/types";
import type { Product } from "@/payload-types";
import {
  countDocuments,
  productDetailSelect,
  productListSelect,
  publishedProductsWhere,
} from "@/lib/cms/query-helpers";

const SORT_MAP: Record<CatalogSort, string> = {
  "title-asc": "title",
  "title-desc": "-title",
  "price-asc": "sortPrice",
  "price-desc": "-sortPrice",
};

export type CatalogFilterIds = {
  categoryIds: string[];
  brandIds: string[];
  stockStatus: string | null;
};

function buildCatalogWhere(filterIds: CatalogFilterIds): Where {
  const filters: Where[] = [];

  if (filterIds.categoryIds.length > 0) {
    filters.push({ categories: { in: filterIds.categoryIds } });
  }

  if (filterIds.brandIds.length > 0) {
    filters.push({ brand: { in: filterIds.brandIds } });
  }

  if (filterIds.stockStatus) {
    filters.push({ stockStatus: { equals: filterIds.stockStatus } });
  }

  return publishedProductsWhere(filters.length > 0 ? { and: filters } : undefined);
}

export async function fetchFilteredProductsPage(
  filterIds: CatalogFilterIds,
  sort: CatalogSort,
  page: number,
  pageSize: number,
): Promise<ProductListItem[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    where: buildCatalogWhere(filterIds),
    sort: SORT_MAP[sort],
    page,
    limit: pageSize,
    depth: 1,
    select: productListSelect,
  });

  return result.docs.map((product) => mapProductListItem(product as Product));
}

export async function fetchFilteredProductsCount(
  filterIds: CatalogFilterIds,
): Promise<number> {
  return countDocuments("products", buildCatalogWhere(filterIds));
}

export async function getCategoryIdsBySlugs(
  slugs: string[],
): Promise<string[]> {
  if (slugs.length === 0) return [];

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "product-categories",
    where: { slug: { in: slugs } },
    limit: slugs.length,
    depth: 0,
    select: { id: true },
  });

  return result.docs.map((doc) => String(doc.id));
}

export async function getBrandIdsBySlugs(slugs: string[]): Promise<string[]> {
  if (slugs.length === 0) return [];

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "brands",
    where: { slug: { in: slugs } },
    limit: slugs.length,
    depth: 0,
    select: { id: true },
  });

  return result.docs.map((doc) => String(doc.id));
}

async function countProductsForCategory(categoryId: string): Promise<number> {
  return countDocuments(
    "products",
    publishedProductsWhere({
      categories: { in: [categoryId] },
    }),
  );
}

async function countProductsForBrand(brandId: string): Promise<number> {
  return countDocuments(
    "products",
    publishedProductsWhere({
      brand: { equals: brandId },
    }),
  );
}

export async function getCategoriesWithCounts(): Promise<CategoryItem[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "product-categories",
    sort: "title",
    limit: 1000,
    depth: 0,
    select: { id: true, title: true, slug: true },
  });

  const categories = await Promise.all(
    result.docs.map(async (doc) =>
      mapCategoryItem(
        doc as { id: string | number; title: string; slug: string },
        await countProductsForCategory(String(doc.id)),
      ),
    ),
  );

  return categories.filter((category) => category.productCount > 0);
}

export async function getBrandsWithCounts(): Promise<BrandItem[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "brands",
    sort: "title",
    limit: 1000,
    depth: 0,
    select: { id: true, title: true, slug: true },
  });

  const brands = await Promise.all(
    result.docs.map(async (doc) =>
      mapBrandItem(
        doc as { id: string | number; title: string; slug: string },
        await countProductsForBrand(String(doc.id)),
      ),
    ),
  );

  return brands.filter((brand) => brand.productCount > 0);
}

export async function getProductBySlug(slug: string): Promise<ProductDetail | null> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    where: publishedProductsWhere({ slug: { equals: slug } }),
    limit: 1,
    depth: 2,
    select: productDetailSelect,
  });

  const product = result.docs[0];
  return product ? mapProductDetail(product as Product) : null;
}

export async function getCategoryBySlug(slug: string): Promise<{
  _id: string;
  title: string;
  slug: string;
  description: string | null;
} | null> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "product-categories",
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    select: { id: true, title: true, slug: true, description: true },
  });

  const category = result.docs[0] as {
    id: string | number;
    title: string;
    slug: string;
    description?: string | null;
  } | undefined;
  if (!category) return null;

  return {
    _id: String(category.id),
    title: category.title,
    slug: category.slug,
    description: category.description ?? null,
  };
}

export async function getProductsByCategory(
  categoryId: string,
  page: number,
  pageSize: number,
): Promise<ProductListItem[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    where: publishedProductsWhere({
      categories: { in: [categoryId] },
    }),
    sort: "title",
    page,
    limit: pageSize,
    depth: 1,
    select: productListSelect,
  });

  return result.docs.map((product) => mapProductListItem(product as Product));
}

export async function getCategoryProductCount(categoryId: string): Promise<number> {
  return countDocuments(
    "products",
    publishedProductsWhere({
      categories: { in: [categoryId] },
    }),
  );
}

export async function searchProducts(
  term: string,
  limit: number,
): Promise<SearchResult[]> {
  const payload = await getPayloadClient();
  const normalizedTerm = term.trim();
  if (!normalizedTerm) return [];

  const result = await payload.find({
    collection: "products",
    where: publishedProductsWhere({
      or: [
        { title: { like: normalizedTerm } },
        { sku: { like: normalizedTerm } },
        { sku: { equals: normalizedTerm } },
      ],
    }),
    limit: Math.max(limit * 3, 50),
    depth: 1,
    select: productListSelect,
  });

  return result.docs
    .map((product) =>
      scoreSearchResult(
        mapProductListItem(product as Product),
        normalizedTerm,
        normalizedTerm,
      ),
    )
    .sort((left, right) => (right._score ?? 0) - (left._score ?? 0))
    .slice(0, limit);
}

export async function getProductsByCategoryIds(
  categoryIds: string[],
): Promise<SolutionProductListItem[]> {
  if (categoryIds.length === 0) return [];

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    where: publishedProductsWhere({
      categories: { in: categoryIds },
    }),
    sort: "title",
    limit: 48,
    depth: 2,
    select: productListSelect,
  });

  return result.docs.map((product) => mapSolutionProductListItem(product as Product));
}

export async function getLegalPageBySlug(slug: string) {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "legal-pages",
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
  });

  const page = result.docs[0];
  if (!page) return null;

  return {
    title: page.title,
    slug: page.slug,
    bodyHtml: page.bodyHtml ?? null,
    seoTitle: page.seo?.metaTitle ?? page.title,
    seoDescription: page.seo?.metaDescription ?? null,
  };
}

export async function getPracticeSolutionBySlug(slug: string) {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "practice-solutions",
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 2,
  });

  return result.docs[0] ?? null;
}

export async function getPracticeSolutionNav(): Promise<
  Array<{ title: string; slug: string }>
> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "practice-solutions",
    sort: "sortOrder",
    limit: 100,
    depth: 0,
    select: { title: true, slug: true },
  });

  return result.docs.map((doc) => ({
    title: doc.title as string,
    slug: doc.slug as string,
  }));
}
