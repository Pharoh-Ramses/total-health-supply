import type { CatalogParams } from "@/lib/catalog-params";
import {
  fetchFilteredProductsResult,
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
  try {
    const filterIds = await resolveFilterIds(params);
    const start = (params.page - 1) * pageSize;
    const end = start + pageSize;

    const { products, total } = await fetchFilteredProductsResult(
      filterIds,
      params.sort,
      start,
      end,
    );

    return {
      products,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  } catch (error) {
    console.error("[catalog] Payload unavailable", error);
    return { products: [], total: 0, totalPages: 1 };
  }
}
