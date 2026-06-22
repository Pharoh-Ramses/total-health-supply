import type { Where } from "payload";

import type { CatalogSort } from "@/lib/catalog-params";
import { cachePayloadQuery } from "@/lib/payload/cache";
import { getPayloadClient } from "@/lib/payload/client";
import { mapProductListItem } from "@/lib/payload/mappers";
import {
  productListSelect,
  publishedProductWhere,
} from "@/lib/payload/queries";
import type { ProductListItem } from "@/lib/payload/types";

const CATALOG_CACHE_REVALIDATE_SECONDS = 60 * 60;

const SORT_ORDERS: Record<CatalogSort, string> = {
  "title-asc": "title",
  "title-desc": "-title",
  "price-asc": "price",
  "price-desc": "-price",
};

export type CatalogFilterIds = {
  categoryIds: string[];
  brandIds: string[];
  stockStatus: string | null;
};

export type FilteredProductsResult = {
  products: ProductListItem[];
  total: number;
};

function buildFilterWhere(filterIds: CatalogFilterIds): Where {
  const filters: Where[] = [];

  if (filterIds.categoryIds.length > 0) {
    filters.push({ categories: { contains: filterIds.categoryIds } });
  }

  if (filterIds.brandIds.length > 0) {
    filters.push({ brand: { in: filterIds.brandIds } });
  }

  if (filterIds.stockStatus) {
    filters.push({ stockStatus: { equals: filterIds.stockStatus } });
  }

  return publishedProductWhere(filters);
}

export const fetchFilteredProductsResult = cachePayloadQuery(
  async (
    filterIds: CatalogFilterIds,
    sort: CatalogSort,
    start: number,
    end: number,
  ): Promise<FilteredProductsResult> => {
    const payload = await getPayloadClient();
    const limit = Math.max(1, end - start);
    const page = Math.floor(start / limit) + 1;
    const result = await payload.find({
      collection: "products",
      depth: 2,
      limit,
      overrideAccess: true,
      page,
      select: productListSelect,
      sort: SORT_ORDERS[sort],
      where: buildFilterWhere(filterIds),
    });

    return {
      products: result.docs.map(mapProductListItem),
      total: result.totalDocs,
    };
  },
  ["filtered-products-result"],
  {
    revalidate: CATALOG_CACHE_REVALIDATE_SECONDS,
    tags: ["payload", "catalog", "products"],
  },
);

export async function fetchFilteredProductsPage(
  filterIds: CatalogFilterIds,
  sort: CatalogSort,
  start: number,
  end: number,
): Promise<ProductListItem[]> {
  const result = await fetchFilteredProductsResult(filterIds, sort, start, end);
  return result.products;
}

export async function fetchFilteredProductsCount(
  filterIds: CatalogFilterIds,
): Promise<number> {
  const result = await fetchFilteredProductsResult(filterIds, "title-asc", 0, 1);
  return result.total;
}
