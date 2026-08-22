import { api } from "@ths/backend/api";

import type { CatalogSort } from "@/lib/catalog-params";
import {
  categoryDescription,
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
} from "@/lib/catalog/types";
import { getConvexHttpClient } from "@/lib/convex/client";

function now() {
  return Date.now();
}

async function loadCatalog() {
  const client = getConvexHttpClient();
  if (!client) return [];
  return await client.query(api.storefronts.catalog, {
    storefrontSlug: THS_STOREFRONT_SLUG,
    now: now(),
  });
}

async function loadFacets() {
  const client = getConvexHttpClient();
  if (!client) return { brands: [], categories: [] };
  return await client.query(api.storefronts.facets, {
    storefrontSlug: THS_STOREFRONT_SLUG,
    now: now(),
  });
}

function sortProducts(
  products: ProductListItem[],
  sort: CatalogSort,
): ProductListItem[] {
  const copy = [...products];
  copy.sort((a, b) => {
    switch (sort) {
      case "title-desc":
        return b.title.localeCompare(a.title);
      case "price-asc":
        return (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY);
      case "price-desc":
        return (b.price ?? Number.NEGATIVE_INFINITY) - (a.price ?? Number.NEGATIVE_INFINITY);
      case "title-asc":
      default:
        return a.title.localeCompare(b.title);
    }
  });
  return copy;
}

export async function getCatalogRows() {
  try {
    return await loadCatalog();
  } catch (error) {
    console.warn("[catalog] Convex catalog unavailable", error);
    return [];
  }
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
  const wanted = new Set(ids);
  const rows = await getCatalogRows();
  return rows
    .filter((row) => wanted.has(row.skuId) || wanted.has(row.sku))
    .map(mapCatalogDetail);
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

export async function getCategoriesWithProductCounts(): Promise<CategoryItem[]> {
  try {
    const facets = await loadFacets();
    return facets.categories.map(mapFacetCategory);
  } catch (error) {
    console.warn("[catalog] categories unavailable", error);
    return [];
  }
}

export async function getCategoryBySlug(slug: string): Promise<
  | (CategoryItem & { description: string | null; metaDescription: string | null })
  | null
> {
  const categories = await getCategoriesWithProductCounts();
  const category = categories.find((item) => item.slug === slug);
  if (!category) return null;
  const description = categoryDescription(slug);
  return {
    ...category,
    description,
    metaDescription: description,
  };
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

export async function getFeaturedProducts(limit = 8): Promise<ProductListItem[]> {
  const rows = await getCatalogRows();
  return rows
    .filter((row) => row.available > 0)
    .slice(0, limit)
    .map(mapCatalogListItem);
}

export async function getCatalogStats(): Promise<{
  productCount: number;
  brandCount: number;
}> {
  const [rows, brands] = await Promise.all([
    getCatalogRows(),
    getBrandsWithProductCounts(),
  ]);
  return {
    productCount: rows.length,
    brandCount: brands.length,
  };
}

export async function getFilteredCatalogPage(
  params: {
    categories: string[];
    brands: string[];
    stock: ProductListItem["stockStatus"] | null;
    sort: CatalogSort;
    page: number;
  },
  pageSize: number,
): Promise<{ products: ProductListItem[]; total: number; totalPages: number }> {
  const rows = await getCatalogRows();
  const brandSet = new Set(params.brands);
  const categorySet = new Set(params.categories);

  const filtered = rows.filter((row) => {
    if (brandSet.size > 0) {
      const slug = row.brand
        ? row.brand
            .toLowerCase()
            .replace(/&/g, "and")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
        : "";
      if (!brandSet.has(slug)) return false;
    }
    if (categorySet.size > 0) {
      const slug =
        row.distributionClass === "provider_only"
          ? "provider-only"
          : row.distributionClass === "otc"
            ? "otc"
            : "";
      if (!categorySet.has(slug)) return false;
    }
    if (params.stock) {
      const status = row.available > 0 ? "instock" : "outofstock";
      if (status !== params.stock) return false;
    }
    return true;
  });

  const products = sortProducts(filtered.map(mapCatalogListItem), params.sort);
  const total = products.length;
  const start = (params.page - 1) * pageSize;
  return {
    products: products.slice(start, start + pageSize),
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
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

export async function getProductSitemapEntries(pageIndex: number, pageSize: number) {
  const rows = await getCatalogRows();
  const inStock = rows.filter((row) => row.available > 0);
  const start = pageIndex * pageSize;
  return inStock.slice(start, start + pageSize);
}

export async function countPublishedProductsForSitemap(): Promise<number> {
  const rows = await getCatalogRows();
  return rows.filter((row) => row.available > 0).length;
}
