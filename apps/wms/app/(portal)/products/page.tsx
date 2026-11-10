import { parseCatalogFilter } from "./catalog-filter";
import { ProductCatalog } from "./product-catalog";

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <ProductCatalog initial={parseCatalogFilter(await searchParams)} />;
}
