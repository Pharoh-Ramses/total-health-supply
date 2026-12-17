import { api } from "@ths/backend/api";

import type { CatalogSort } from "@/lib/catalog-params";
import {
  mapCatalogDetail,
  mapCatalogListItem,
  mapFacetBrand,
  mapFacetCategory,
  type CatalogRow,
} from "@/lib/catalog/mappers";
import { withoutRxPrice } from "@/lib/catalog/rx-price";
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

/** A catalog row as public pages show it, without any Rx price. */
function publicListItem(row: CatalogRow): ProductListItem {
  return withoutRxPrice(mapCatalogListItem(row));
}

export type CatalogPageResult = {
  products: ProductListItem[];
  total: number;
  totalPages: number;
  continueCursor: string | null;
  prevCursor: string | null;
  isDone: boolean;
  paging: "offset" | "cursor";
  failed: boolean;
};

function emptyCatalogPage(): CatalogPageResult {
  return {
    products: [],
    total: 0,
    totalPages: 1,
    continueCursor: null,
    prevCursor: null,
    isDone: true,
    paging: "offset",
    failed: false,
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

async function loadFacets(scope: { categorySlug?: string; brandSlug?: string } = {}) {
  const client = getConvexHttpClient();
  if (!client) return { brands: [], categories: [] };
  const base = { storefrontSlug: THS_STOREFRONT_SLUG, now: now() };
  if (scope.categorySlug || scope.brandSlug) {
    try {
      return await client.query(api.storefronts.facets, { ...base, ...scope });
    } catch (error) {
      console.warn("[catalog] scoped facets unavailable", error);
    }
  }
  return await client.query(api.storefronts.facets, base);
}

export type CatalogFacets = {
  categories: CategoryItem[];
  brands: BrandItem[];
  exactCounts: { categories: boolean; brands: boolean };
};

export async function getCatalogFacets(scope: {
  categorySlug?: string;
  brandSlug?: string;
}): Promise<CatalogFacets> {
  try {
    const facets = await loadFacets(scope);
    const scoped = (facets as { scoped?: { categories: boolean; brands: boolean } })
      .scoped;
    return {
      categories: facets.categories.map(mapFacetCategory),
      brands: facets.brands.map(mapFacetBrand),
      exactCounts: {
        categories: !scope.brandSlug || scoped?.categories === true,
        brands: !scope.categorySlug || scoped?.brands === true,
      },
    };
  } catch (error) {
    console.warn("[catalog] facets unavailable", error);
    return {
      categories: [],
      brands: [],
      exactCounts: { categories: true, brands: true },
    };
  }
}

/** The product page as the public sees it: an Rx product carries no price. */
export async function getProductBySlug(
  slug: string,
): Promise<ProductDetail | null> {
  const product = await getPricedProductBySlug(slug);
  return product && withoutRxPrice(product);
}

/** The product with every price, Rx included. Only a shopper with Rx approval may see it. */
export async function getPricedProductBySlug(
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

async function listingRows(ids: string[]): Promise<CatalogRow[]> {
  if (ids.length === 0) return [];
  const client = getConvexHttpClient();
  if (!client) return [];

  try {
    const at = now();
    const rows: CatalogRow[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const batch = await client.query(api.storefronts.getListingsByIds, {
        storefrontSlug: THS_STOREFRONT_SLUG,
        skuIds: ids.slice(i, i + 50),
        now: at,
      });
      rows.push(...batch);
    }
    return rows;
  } catch (error) {
    console.warn("[catalog] product ids lookup failed", error);
    return [];
  }
}

/** Listings with every price, Rx included, for pricing cart lines. */
export async function getProductsByIds(ids: string[]): Promise<ProductDetail[]> {
  return (await listingRows(ids)).map(mapCatalogDetail);
}

async function exactSku(query: string): Promise<SearchResult | null> {
  const sku = query.trim();
  if (sku.length < 2 || sku.length > 200) return null;
  const codes = new Set([sku, sku.toUpperCase(), sku.toLowerCase()]);
  const matches = (await listingRows([...codes])).filter(row => codes.has(row.sku));
  if (matches.length !== 1) return null;
  const row = matches[0]!;
  if (row.distributionClass !== "otc" || row.retailPrice <= 0) return null;
  return {
    ...publicListItem(row),
    exactHref: `/products/${row.slug}?${new URLSearchParams({ sku: row.sku })}`,
  };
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
    const exact = await exactSku(query);
    if (exact) return [exact];
    const rows = await client.query(api.storefronts.search, {
      storefrontSlug: THS_STOREFRONT_SLUG,
      query,
      limit,
      now: now(),
    });
    return rows.map(publicListItem);
  } catch (error) {
    console.warn("[catalog] search failed", error);
    return [];
  }
}

export async function searchProductsPage(query: string, cursor: string | null) {
  const client = getConvexHttpClient();
  if (!client) throw new Error("Catalog unavailable");
  const exact = cursor === null ? await exactSku(query) : null;
  if (exact?.exactHref) {
    return { products: [exact], exactHref: exact.exactHref, isDone: true, continueCursor: "" };
  }
  const page = await client.query(api.storefronts.searchPage, {
    storefrontSlug: THS_STOREFRONT_SLUG,
    query,
    cursor,
    now: now(),
  });
  return { ...page, exactHref: null, products: page.products.map(publicListItem) };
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
): Promise<CatalogPageResult> {
  if (thsCatalogStockQuery(params.stock) === "none") {
    return emptyCatalogPage();
  }

  const client = getConvexHttpClient();
  if (!client) return { ...emptyCatalogPage(), failed: true };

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
      products: result.products.map(publicListItem),
      total: result.total,
      totalPages: result.totalPages,
      continueCursor: result.continueCursor,
      prevCursor: result.prevCursor ?? null,
      isDone: result.isDone,
      paging:
        result.paging ?? (params.sort.startsWith("price-") ? "cursor" : "offset"),
      failed: false,
    };
  } catch (error) {
    console.warn("[catalog] catalog page unavailable", error);
    return { ...emptyCatalogPage(), failed: true };
  }
}

export async function getProductsByCategoryPage(
  categorySlug: string,
  page: number,
  pageSize: number,
  cursor: string | null = null,
): Promise<CatalogPageResult> {
  return getFilteredCatalogPage(
    {
      categories: [categorySlug],
      brands: [],
      stock: null,
      sort: "title-asc",
      page,
      cursor,
    },
    pageSize,
  );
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
