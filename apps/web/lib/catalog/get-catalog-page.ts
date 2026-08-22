import type { CatalogParams } from "@/lib/catalog-params";
import { getFilteredCatalogPage } from "@/lib/catalog/queries";
import type { ProductListItem } from "@/lib/catalog/types";

export async function getCatalogPageData(
  params: CatalogParams,
  pageSize: number,
): Promise<{
  products: ProductListItem[];
  total: number;
  totalPages: number;
}> {
  return await getFilteredCatalogPage(params, pageSize);
}
