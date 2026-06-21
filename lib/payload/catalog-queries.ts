import type { Where } from "payload";

import type { CatalogSort } from "@/lib/catalog-params";
import { getPayloadClient } from "@/lib/payload/client";
import { mapProductListItem } from "@/lib/payload/mappers";
import { publishedProductWhere } from "@/lib/payload/queries";
import type { ProductListItem } from "@/lib/payload/types";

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

export async function fetchFilteredProductsPage(
  filterIds: CatalogFilterIds,
  sort: CatalogSort,
  start: number,
  end: number,
): Promise<ProductListItem[]> {
  const payload = await getPayloadClient();
  const limit = Math.max(1, end - start);
  const page = Math.floor(start / limit) + 1;
  const result = await payload.find({
    collection: "products",
    depth: 2,
    limit,
    page,
    sort: SORT_ORDERS[sort],
    where: buildFilterWhere(filterIds),
  });

  return result.docs.map(mapProductListItem);
}

export async function fetchFilteredProductsCount(
  filterIds: CatalogFilterIds,
): Promise<number> {
  const payload = await getPayloadClient();
  const result = await payload.count({
    collection: "products",
    where: buildFilterWhere(filterIds),
  });

  return result.totalDocs;
}
