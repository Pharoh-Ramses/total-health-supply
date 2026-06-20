import "server-only";

import type { CatalogParams } from "@/lib/catalog-params";
import {
  fetchFilteredProductsCount,
  fetchFilteredProductsPage,
  getBrandIdsBySlugs,
  getCategoryIdsBySlugs,
  type CatalogFilterIds,
} from "@/lib/cms/queries";

async function resolveFilterIds(params: CatalogParams): Promise<CatalogFilterIds> {
  const [categoryIds, brandIds] = await Promise.all([
    getCategoryIdsBySlugs(params.categories),
    getBrandIdsBySlugs(params.brands),
  ]);

  return {
    categoryIds,
    brandIds,
    stockStatus: params.stock,
  };
}

export async function getCatalogPageData(
  params: CatalogParams,
  pageSize: number,
): Promise<{
  products: Awaited<ReturnType<typeof fetchFilteredProductsPage>>;
  total: number;
  totalPages: number;
}> {
  const filterIds = await resolveFilterIds(params);

  const [products, total] = await Promise.all([
    fetchFilteredProductsPage(
      filterIds,
      params.sort,
      params.page,
      pageSize,
    ),
    fetchFilteredProductsCount(filterIds),
  ]);

  return {
    products,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
