import type { Where } from "payload";

import {
  getCategorySeoContent,
  truncateForMetaDescription,
} from "@/lib/seo/category-content";

import { cachePayloadQuery } from "./cache";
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
const CATALOG_CACHE_REVALIDATE_SECONDS = 60 * 60;
const CATALOG_CACHE_TAGS = ["payload", "catalog", "products"];

export const productListSelect = {
  title: true,
  slug: true,
  sku: true,
  productType: true,
  images: {
    image: true,
    sourceUrl: true,
    alt: true,
    name: true,
  },
  price: true,
  regularPrice: true,
  onSale: true,
  variations: {
    price: true,
  },
  attributes: {
    name: true,
    usedForVariations: true,
  },
  stockStatus: true,
} as const;

const productDetailSelect = {
  ...productListSelect,
  shortDescriptionHtml: true,
  descriptionHtml: true,
  manageStock: true,
  stockQuantity: true,
  weight: true,
  tags: {
    value: true,
  },
  attributes: {
    name: true,
    slug: true,
    visible: true,
    usedForVariations: true,
    options: {
      value: true,
    },
  },
  variations: {
    wooCommerceId: true,
    sku: true,
    name: true,
    descriptionHtml: true,
    attributes: {
      name: true,
      option: true,
    },
    price: true,
    regularPrice: true,
    salePrice: true,
    onSale: true,
    stockStatus: true,
    manageStock: true,
    stockQuantity: true,
    image: {
      image: true,
      sourceUrl: true,
      alt: true,
      name: true,
    },
  },
  categories: true,
  brand: true,
} as const;

const solutionProductSelect = {
  ...productListSelect,
  categories: true,
} as const;

type CatalogRelationCounts = {
  brandCounts: Record<string, number>;
  categoryCounts: Record<string, number>;
};

export type ProductsByCategoryPage = {
  products: ProductListItem[];
  total: number;
};

export function publishedProductWhere(extra: Where[] = []): Where {
  return {
    and: [
      { status: { equals: "publish" } },
      { catalogVisibility: { in: catalogVisibility } },
      ...extra,
    ],
  };
}

const getCatalogRelationCounts = cachePayloadQuery(
  async (): Promise<CatalogRelationCounts> => {
    const payload = await getPayloadClient();
    const pool = (payload.db as unknown as {
      pool: {
        query<T extends Record<string, unknown>>(
          sql: string,
          values?: unknown[],
        ): Promise<{ rows: T[] }>;
      };
    }).pool;

    const [categoryRows, brandRows] = await Promise.all([
      pool.query<{ count: number | string; id: string | null }>(
        `select r.payload_product_categories_id as id, count(distinct p.id)::int as count
         from payload_products p
         join payload_products_rels r on r.parent_id = p.id and r.path = 'categories'
         where p.status::text = 'publish'
           and p.catalog_visibility::text = any($1::text[])
         group by r.payload_product_categories_id`,
        [catalogVisibility],
      ),
      pool.query<{ count: number | string; id: string | null }>(
        `select brand_id as id, count(*)::int as count
         from payload_products
         where status::text = 'publish'
           and catalog_visibility::text = any($1::text[])
           and brand_id is not null
         group by brand_id`,
        [catalogVisibility],
      ),
    ]);

    return {
      brandCounts: Object.fromEntries(
        brandRows.rows.flatMap((row) =>
          row.id ? [[row.id, Number(row.count)] as const] : [],
        ),
      ),
      categoryCounts: Object.fromEntries(
        categoryRows.rows.flatMap((row) =>
          row.id ? [[row.id, Number(row.count)] as const] : [],
        ),
      ),
    };
  },
  ["catalog-relation-counts"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: CATALOG_CACHE_TAGS,
  },
);

const getCachedProductsCount = cachePayloadQuery(
  async (where: Where): Promise<number> => {
    const payload = await getPayloadClient();
    const result = await payload.count({ collection: "products", where });
    return result.totalDocs;
  },
  ["products-count"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: CATALOG_CACHE_TAGS,
  },
);

export async function getProductsCount(
  where: Where = publishedProductWhere(),
): Promise<number> {
  return getCachedProductsCount(where);
}

export const getBrandsCount = cachePayloadQuery(
  async (): Promise<number> => {
    const payload = await getPayloadClient();
    const result = await payload.count({ collection: "brands" });
    return result.totalDocs;
  },
  ["brands-count"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: ["payload", "catalog", "brands"],
  },
);

const getCachedFeaturedProducts = cachePayloadQuery(
  async (limit: number): Promise<ProductListItem[]> => {
    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "products",
      depth: 2,
      limit,
      overrideAccess: true,
      select: productListSelect,
      sort: "-updatedAt",
      where: publishedProductWhere([{ featured: { equals: true } }]),
    });

    return result.docs.map(mapProductListItem);
  },
  ["featured-products"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: CATALOG_CACHE_TAGS,
  },
);

export async function getFeaturedProducts(limit = 8): Promise<ProductListItem[]> {
  return getCachedFeaturedProducts(limit);
}

export const getProductBySlug = cachePayloadQuery(
  async (slug: string): Promise<ProductDetail | null> => {
    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "products",
      depth: 2,
      limit: 1,
      overrideAccess: true,
      select: productDetailSelect,
      where: publishedProductWhere([{ slug: { equals: slug } }]),
    });

    const product = result.docs[0];
    return product ? mapProductDetail(product) : null;
  },
  ["product-by-slug"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: CATALOG_CACHE_TAGS,
  },
);

export const getCategoriesWithProductCounts = cachePayloadQuery(
  async (): Promise<CategoryItem[]> => {
    try {
      const payload = await getPayloadClient();
      const [result, counts] = await Promise.all([
        payload.find({
          collection: "product-categories",
          depth: 0,
          limit: 1000,
          overrideAccess: true,
          pagination: false,
          select: {
            title: true,
            slug: true,
          },
          sort: "title",
        }),
        getCatalogRelationCounts(),
      ]);

      return result.docs
        .map((doc) => {
          const id = getRelationId(doc);
          return mapCategoryItem(doc, id ? (counts.categoryCounts[id] ?? 0) : 0);
        })
        .filter((item) => item.productCount > 0);
    } catch (error) {
      console.error("[catalog] categories unavailable", error);
      return [];
    }
  },
  ["categories-with-product-counts"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: ["payload", "catalog", "categories", "products"],
  },
);

export const getBrandsWithProductCounts = cachePayloadQuery(
  async (): Promise<BrandItem[]> => {
    try {
      const payload = await getPayloadClient();
      const [result, counts] = await Promise.all([
        payload.find({
          collection: "brands",
          depth: 0,
          limit: 1000,
          overrideAccess: true,
          pagination: false,
          select: {
            title: true,
            slug: true,
          },
          sort: "title",
        }),
        getCatalogRelationCounts(),
      ]);

      return result.docs
        .map((doc) => {
          const id = getRelationId(doc);
          return mapBrandItem(doc, id ? (counts.brandCounts[id] ?? 0) : 0);
        })
        .filter((item) => item.productCount > 0);
    } catch (error) {
      console.error("[catalog] brands unavailable", error);
      return [];
    }
  },
  ["brands-with-product-counts"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: ["payload", "catalog", "brands", "products"],
  },
);

const getCachedCategoryIdMapBySlugs = cachePayloadQuery(
  async (slugs: string[]): Promise<Record<string, string>> => {
    if (slugs.length === 0) return {};

    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "product-categories",
      depth: 0,
      limit: slugs.length,
      overrideAccess: true,
      pagination: false,
      select: {
        slug: true,
      },
      where: { slug: { in: slugs } },
    });

    const map: Record<string, string> = {};
    for (const doc of result.docs) {
      const id = getRelationId(doc);
      const slug =
        typeof doc === "object" &&
        doc !== null &&
        "slug" in doc &&
        typeof doc.slug === "string"
          ? doc.slug
          : null;
      if (id && slug) map[slug] = id;
    }
    return map;
  },
  ["category-id-map-by-slugs"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: ["payload", "catalog", "categories"],
  },
);

export async function getCategoryIdMapBySlugs(
  slugs: string[],
): Promise<Record<string, string>> {
  return getCachedCategoryIdMapBySlugs([...new Set(slugs)].sort());
}

export async function getCategoryIdsBySlugs(slugs: string[]): Promise<string[]> {
  const map = await getCategoryIdMapBySlugs(slugs);
  return Object.values(map);
}

const getCachedBrandIdsBySlugs = cachePayloadQuery(
  async (slugs: string[]): Promise<string[]> => {
    if (slugs.length === 0) return [];

    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "brands",
      depth: 0,
      limit: slugs.length,
      overrideAccess: true,
      pagination: false,
      select: {},
      where: { slug: { in: slugs } },
    });

    return result.docs
      .map(getRelationId)
      .filter((id): id is string => Boolean(id));
  },
  ["brand-ids-by-slugs"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: ["payload", "catalog", "brands"],
  },
);

export async function getBrandIdsBySlugs(slugs: string[]): Promise<string[]> {
  return getCachedBrandIdsBySlugs([...new Set(slugs)].sort());
}

export const getCategoryBySlug = cachePayloadQuery(
  async (slug: string): Promise<{
    _id: string;
    description: string | null;
    metaDescription: string | null;
    slug: string;
    title: string;
  } | null> => {
    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "product-categories",
      depth: 0,
      limit: 1,
      overrideAccess: true,
      select: {
        title: true,
        slug: true,
        description: true,
      },
      where: { slug: { equals: slug } },
    });

    const doc = result.docs[0] as unknown as Record<string, unknown> | undefined;
    const id = doc ? getRelationId(doc) : null;

    if (!doc || !id || typeof doc.title !== "string" || typeof doc.slug !== "string") {
      return null;
    }

    const cmsDescription =
      typeof doc.description === "string" && doc.description.trim()
        ? doc.description.trim()
        : null;
    const seo = getCategorySeoContent(doc.slug);

    // Body: CMS wins when set; else curated intro.
    // Meta: when CMS owns the body, derive meta from CMS (no separate meta field yet)
    // so SERP snippet and on-page copy stay aligned; otherwise use curated meta.
    const description = cmsDescription ?? seo?.intro ?? null;
    const metaDescription = cmsDescription
      ? truncateForMetaDescription(cmsDescription)
      : (seo?.metaDescription ?? null);

    return {
      _id: id,
      title: doc.title,
      slug: doc.slug,
      description,
      metaDescription,
    };
  },
  ["category-by-slug"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: ["payload", "catalog", "categories"],
  },
);

export const getProductsByCategoryPage = cachePayloadQuery(
  async (
    categoryId: string,
    page: number,
    limit: number,
  ): Promise<ProductsByCategoryPage> => {
    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "products",
      depth: 2,
      limit,
      overrideAccess: true,
      page,
      select: productListSelect,
      sort: "title",
      where: publishedProductWhere([{ categories: { contains: categoryId } }]),
    });

    return {
      products: result.docs.map(mapProductListItem),
      total: result.totalDocs,
    };
  },
  ["products-by-category-page"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: CATALOG_CACHE_TAGS,
  },
);

export async function getProductsByCategory(
  categoryId: string,
  page: number,
  limit: number,
): Promise<ProductListItem[]> {
  const result = await getProductsByCategoryPage(categoryId, page, limit);
  return result.products;
}

export async function countProductsByCategoryId(categoryId: string): Promise<number> {
  const counts = await getCatalogRelationCounts();
  return counts.categoryCounts[categoryId] ?? 0;
}

export async function countProductsByBrandId(brandId: string): Promise<number> {
  const counts = await getCatalogRelationCounts();
  return counts.brandCounts[brandId] ?? 0;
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
    overrideAccess: true,
    select: productListSelect,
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

const getCachedProductsByCategoryIds = cachePayloadQuery(
  async (
    categoryIds: string[],
    limit: number,
  ): Promise<SolutionProductListItem[]> => {
    if (categoryIds.length === 0) return [];

    const payload = await getPayloadClient();
    const result = await payload.find({
      collection: "products",
      depth: 2,
      limit,
      overrideAccess: true,
      select: solutionProductSelect,
      sort: "title",
      where: publishedProductWhere([{ categories: { contains: categoryIds } }]),
    });

    return result.docs.map(mapSolutionProduct);
  },
  ["products-by-category-ids"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: CATALOG_CACHE_TAGS,
  },
);

export async function getProductsByCategoryIds(
  categoryIds: string[],
  limit = 48,
): Promise<SolutionProductListItem[]> {
  return getCachedProductsByCategoryIds([...new Set(categoryIds)].sort(), limit);
}
