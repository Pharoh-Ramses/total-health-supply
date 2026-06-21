import type { CatalogParams } from "@/lib/catalog-params";
import {
  fetchFilteredProductsCount,
  fetchFilteredProductsPage,
  type CatalogFilterIds,
} from "@/lib/payload/catalog-queries";
import {
  getBrandIdsBySlugs,
  getCategoryIdsBySlugs,
} from "@/lib/payload/queries";
import type { ProductListItem } from "@/lib/payload/types";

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
