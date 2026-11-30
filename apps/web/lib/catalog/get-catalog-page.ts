import type { CatalogParams } from "@/lib/catalog-params";
import { getFilteredCatalogPage, type CatalogPageResult } from "@/lib/catalog/queries";

export async function getCatalogPageData(
  params: CatalogParams,
  pageSize: number,
): Promise<CatalogPageResult> {
  return await getFilteredCatalogPage(params, pageSize);
}
