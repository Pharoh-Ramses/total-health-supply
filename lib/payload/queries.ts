import type { Where } from "payload";

import { getPayloadClient } from "./client";
import {
  getRelationId,
  mapBrandItem,
  mapCategoryItem,
  mapProductDetail,
  mapProductListItem,
  mapSolutionProduct,
} from "./mappers";
import type {
  BrandItem,
  CategoryItem,
  ProductDetail,
  ProductListItem,
  SearchResult,
  SolutionProductListItem,
} from "./types";

const catalogVisibility = ["visible", "catalog", "search"];

export function publishedProductWhere(extra: Where[] = []): Where {
  return {
    and: [
      { status: { equals: "publish" } },
      { catalogVisibility: { in: catalogVisibility } },
      ...extra,
    ],
  };
}

export async function getProductsCount(where: Where = publishedProductWhere()): Promise<number> {
  const payload = await getPayloadClient();
  const result = await payload.count({ collection: "products", where });
  return result.totalDocs;
}

export async function getBrandsCount(): Promise<number> {
  const payload = await getPayloadClient();
  const result = await payload.count({ collection: "brands" });
  return result.totalDocs;
}

export async function getFeaturedProducts(limit = 8): Promise<ProductListItem[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    depth: 2,
    limit,
    sort: "-updatedAt",
    where: publishedProductWhere([{ featured: { equals: true } }]),
  });

  return result.docs.map(mapProductListItem);
}

export async function getProductBySlug(slug: string): Promise<ProductDetail | null> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    depth: 2,
    limit: 1,
    where: publishedProductWhere([{ slug: { equals: slug } }]),
  });

  const product = result.docs[0];
  return product ? mapProductDetail(product) : null;
}

export async function getCategoriesWithProductCounts(): Promise<CategoryItem[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "product-categories",
    depth: 0,
    limit: 1000,
    pagination: false,
    sort: "title",
  });

  const items = await Promise.all(
    result.docs.map(async (doc) => {
      const id = getRelationId(doc);
      const count = id ? await countProductsByCategoryId(id) : 0;
      return mapCategoryItem(doc, count);
    }),
  );

  return items.filter((item) => item.productCount > 0);
}

export async function getBrandsWithProductCounts(): Promise<BrandItem[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "brands",
    depth: 0,
    limit: 1000,
    pagination: false,
    sort: "title",
  });

  const items = await Promise.all(
    result.docs.map(async (doc) => {
      const id = getRelationId(doc);
      const count = id ? await countProductsByBrandId(id) : 0;
      return mapBrandItem(doc, count);
    }),
  );

  return items.filter((item) => item.productCount > 0);
}

export async function getCategoryIdsBySlugs(slugs: string[]): Promise<string[]> {
  if (slugs.length === 0) return [];

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "product-categories",
    depth: 0,
    limit: slugs.length,
    pagination: false,
    where: { slug: { in: slugs } },
  });

  return result.docs
    .map(getRelationId)
    .filter((id): id is string => Boolean(id));
}

export async function getBrandIdsBySlugs(slugs: string[]): Promise<string[]> {
  if (slugs.length === 0) return [];

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "brands",
    depth: 0,
    limit: slugs.length,
    pagination: false,
    where: { slug: { in: slugs } },
  });

  return result.docs
    .map(getRelationId)
    .filter((id): id is string => Boolean(id));
}

export async function getCategoryBySlug(slug: string): Promise<{
  _id: string;
  description: string | null;
  slug: string;
  title: string;
} | null> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "product-categories",
    depth: 0,
    limit: 1,
    where: { slug: { equals: slug } },
  });

  const doc = result.docs[0] as unknown as Record<string, unknown> | undefined;
  const id = doc ? getRelationId(doc) : null;

  if (!doc || !id || typeof doc.title !== "string" || typeof doc.slug !== "string") {
    return null;
  }

  return {
    _id: id,
    title: doc.title,
    slug: doc.slug,
    description: typeof doc.description === "string" ? doc.description : null,
  };
}

export async function getProductsByCategory(
  categoryId: string,
  page: number,
  limit: number,
): Promise<ProductListItem[]> {
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    depth: 2,
    limit,
    page,
    sort: "title",
    where: publishedProductWhere([{ categories: { contains: categoryId } }]),
  });

  return result.docs.map(mapProductListItem);
}

export async function countProductsByCategoryId(categoryId: string): Promise<number> {
  return getProductsCount(
    publishedProductWhere([{ categories: { contains: categoryId } }]),
  );
}

export async function countProductsByBrandId(brandId: string): Promise<number> {
  return getProductsCount(publishedProductWhere([{ brand: { equals: brandId } }]));
}

export async function searchProducts(
  query: string,
  limit = 48,
): Promise<SearchResult[]> {
  const payload = await getPayloadClient();
  const exactSku = query.toUpperCase();
  const result = await payload.find({
    collection: "products",
    depth: 2,
    limit,
    sort: "title",
    where: publishedProductWhere([
      {
        or: [
          { title: { like: query } },
          { sku: { like: query } },
          { sku: { equals: exactSku } },
        ],
      },
    ]),
  });

  return result.docs.map(mapProductListItem);
}

export async function getProductsByCategoryIds(
  categoryIds: string[],
  limit = 48,
): Promise<SolutionProductListItem[]> {
  if (categoryIds.length === 0) return [];

  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    depth: 2,
    limit,
    sort: "title",
    where: publishedProductWhere([{ categories: { contains: categoryIds } }]),
  });

  return result.docs.map(mapSolutionProduct);
}
