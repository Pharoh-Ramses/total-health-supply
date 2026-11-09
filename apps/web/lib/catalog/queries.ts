import { api } from "@ths/backend/api";

import type { CatalogSort } from "@/lib/catalog-params";
import {
  mapCatalogDetail,
  mapCatalogListItem,
  mapFacetBrand,
  mapFacetCategory,
} from "@/lib/catalog/mappers";
import { THS_STOREFRONT_SLUG } from "@/lib/catalog/storefront";
import type {
  BrandItem,
  CategoryItem,
  ProductDetail,
  ProductListItem,
  SearchResult,
  StockStatus,
} from "@/lib/catalog/types";
import { getConvexHttpClient } from "@/lib/convex/client";
import { getCategorySeoContent } from "@/lib/seo/category-content";

function now() {
  return Date.now();
}

function emptyCatalogPage() {
  return {
    products: [] as ProductListItem[],
    total: 0,
    totalPages: 1,
    continueCursor: null,
    isDone: true,
  };
}

/**
 * THS sells every active listing. "instock" is that full active set, so the
 * storefront must not ask Convex to drop rows whose warehouse available is 0.
 * Out-of-stock and backorder match nothing: inactive listings are already
 * hidden, and active ones are displayed as in stock.
 */
export function thsCatalogStockQuery(
  stock: StockStatus | null,
): "active" | "none" {
  if (stock === "outofstock" || stock === "onbackorder") return "none";
  return "active";
}

async function loadFacets() {
  const client = getConvexHttpClient();
  if (!client) return { brands: [], categories: [] };
  return await client.query(api.storefronts.facets, {
    storefrontSlug: THS_STOREFRONT_SLUG,
    now: now(),
  });
}

export async function getProductBySlug(
  slug: string,
): Promise<ProductDetail | null> {
  const client = getConvexHttpClient();
  if (!client) return null;

  try {
    const row = await client.query(api.storefronts.getListingBySlug, {
      storefrontSlug: THS_STOREFRONT_SLUG,
      slug,
      now: now(),
    });
    return row ? mapCatalogDetail(row) : null;
  } catch (error) {
    console.warn("[catalog] product lookup failed", error);
    return null;
  }
}

export async function getProductsByIds(
  ids: string[],
): Promise<ProductDetail[]> {
  if (ids.length === 0) return [];
  const client = getConvexHttpClient();
  if (!client) return [];

  try {
    const rows = await client.query(api.storefronts.getListingsByIds, {
      storefrontSlug: THS_STOREFRONT_SLUG,
      skuIds: ids,
      now: now(),
    });
    return rows.map(mapCatalogDetail);
  } catch (error) {
    console.warn("[catalog] product ids lookup failed", error);
    return [];
  }
}

export async function getBrandsWithProductCounts(): Promise<BrandItem[]> {
  try {
    const facets = await loadFacets();
    return facets.brands.map(mapFacetBrand);
  } catch (error) {
    console.warn("[catalog] brands unavailable", error);
    return [];
  }
}

export async function getCategoriesWithProductCounts(): Promise<
  CategoryItem[]
> {
  try {
    const facets = await loadFacets();
    return facets.categories.map(mapFacetCategory);
  } catch (error) {
    console.warn("[catalog] categories unavailable", error);
    return [];
  }
}

export async function getCategoryBySlug(slug: string): Promise<
  | (CategoryItem & {
      description: string | null;
      metaDescription: string | null;
      children: CategoryItem[];
    })
  | null
> {
  const client = getConvexHttpClient();
  if (!client) return null;

  try {
    const category = await client.query(api.categories.getBySlug, { slug });
    if (!category) return null;
    const seo = getCategorySeoContent(slug);
    return {
      _id: category.slug,
      title: category.title,
      slug: category.slug,
      productCount: category.productCount,
      description: seo?.intro ?? category.description,
      metaDescription: seo?.metaDescription ?? category.description,
      children: category.children.map(mapFacetCategory),
    };
  } catch (error) {
    console.warn("[catalog] category lookup failed", error);
    return null;
  }
}

export async function searchProducts(
  query: string,
  limit = 12,
): Promise<SearchResult[]> {
  const client = getConvexHttpClient();
  if (!client) return [];

  try {
    const rows = await client.query(api.storefronts.search, {
      storefrontSlug: THS_STOREFRONT_SLUG,
      query,
      limit,
      now: now(),
    });
    return rows.map(mapCatalogListItem);
  } catch (error) {
    console.warn("[catalog] search failed", error);
    return [];
  }
}

export async function searchProductsPage(query: string, cursor: string | null) {
  const client = getConvexHttpClient();
  if (!client) throw new Error("Catalog unavailable");
  const page = await client.query(api.storefronts.searchPage, {
    storefrontSlug: THS_STOREFRONT_SLUG,
    query,
    cursor,
    now: now(),
  });
  return { ...page, products: page.products.map(mapCatalogListItem) };
}

export async function getFeaturedProducts(
  limit = 8,
): Promise<ProductListItem[]> {
  const page = await getFilteredCatalogPage(
    {
      categories: [],
      brands: [],
      stock: null,
      sort: "title-asc",
      page: 1,
    },
    limit,
  );
  return page.products;
}

export async function getCatalogStats(): Promise<{
  productCount: number;
  brandCount: number;
}> {
  const client = getConvexHttpClient();
  if (!client) return { productCount: 0, brandCount: 0 };

  try {
    const stats = await client.query(api.storefronts.stats, {
      storefrontSlug: THS_STOREFRONT_SLUG,
    });
    return {
      productCount: stats.listingCount,
      brandCount: stats.brandCount,
    };
  } catch (error) {
    console.warn("[catalog] stats unavailable", error);
    return { productCount: 0, brandCount: 0 };
  }
}

export async function getFilteredCatalogPage(
  params: {
    categories: string[];
    brands: string[];
    stock: ProductListItem["stockStatus"] | null;
    sort: CatalogSort;
    page: number;
    cursor?: string | null;
  },
  pageSize: number,
): Promise<{
  products: ProductListItem[];
  total: number;
  totalPages: number;
  continueCursor: string | null;
  isDone: boolean;
}> {
  if (thsCatalogStockQuery(params.stock) === "none") {
    return emptyCatalogPage();
  }

  const client = getConvexHttpClient();
  if (!client) return emptyCatalogPage();

  try {
    const result = await client.query(api.storefronts.catalogPage, {
      storefrontSlug: THS_STOREFRONT_SLUG,
      now: now(),
      page: params.page,
      pageSize,
      sort: params.sort,
      categorySlug: params.categories[0],
      brandSlug: params.brands[0],
      cursor: params.cursor,
    });
    return {
      products: result.products.map(mapCatalogListItem),
      total: result.total,
      totalPages: result.totalPages,
      continueCursor: result.continueCursor,
      isDone: result.isDone,
    };
  } catch (error) {
    console.warn("[catalog] catalog page unavailable", error);
    return emptyCatalogPage();
  }
}

export async function getProductsByCategoryPage(
  categorySlug: string,
  page: number,
  pageSize: number,
): Promise<{ products: ProductListItem[]; total: number }> {
  const result = await getFilteredCatalogPage(
    {
      categories: [categorySlug],
      brands: [],
      stock: null,
      sort: "title-asc",
      page,
    },
    pageSize,
  );
  return { products: result.products, total: result.total };
}

export async function getProductSitemapEntries(
  pageIndex: number,
  pageSize: number,
) {
  const client = getConvexHttpClient();
  if (!client) return [];

  try {
    return await client.query(api.storefronts.sitemapPage, {
      storefrontSlug: THS_STOREFRONT_SLUG,
      pageIndex,
      pageSize,
    });
  } catch (error) {
    console.warn("[catalog] sitemap page unavailable", error);
    return [];
  }
}

export async function countPublishedProductsForSitemap(): Promise<number> {
  const stats = await getCatalogStats();
  return stats.productCount;
}
