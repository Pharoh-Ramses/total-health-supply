import type { CatalogParams } from "@/lib/catalog-params";
import {
  fetchFilteredProductsCount,
  fetchFilteredProductsPage,
  type CatalogFilterIds,
} from "@/lib/sanity/catalog-queries";
import {
  brandIdsBySlugsQuery,
  categoryIdsBySlugsQuery,
} from "@/lib/sanity/queries";
import type { ProductListItem } from "@/lib/sanity/types";
import { client } from "@/sanity/lib/client";

async function resolveFilterIds(params: CatalogParams): Promise<CatalogFilterIds> {
  const [categoryDocs, brandDocs] = await Promise.all([
    params.categories.length > 0
      ? client.fetch<Array<{ _id: string }>>(categoryIdsBySlugsQuery, {
          slugs: params.categories,
        })
      : Promise.resolve([]),
    params.brands.length > 0
      ? client.fetch<Array<{ _id: string }>>(brandIdsBySlugsQuery, {
          slugs: params.brands,
        })
      : Promise.resolve([]),
  ]);

  return {
    categoryIds: categoryDocs.map((doc) => doc._id),
    brandIds: brandDocs.map((doc) => doc._id),
    stockStatus: params.stock,
  };
}

export async function getCatalogPageData(
  params: CatalogParams,
  pageSize: number,
): Promise<{
  products: ProductListItem[];
  total: number;
  totalPages: number;
}> {
  const filterIds = await resolveFilterIds(params);
  const start = (params.page - 1) * pageSize;
  const end = start + pageSize;

  const [products, total] = await Promise.all([
    fetchFilteredProductsPage(filterIds, params.sort, start, end),
    fetchFilteredProductsCount(filterIds),
  ]);

  return {
    products,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
