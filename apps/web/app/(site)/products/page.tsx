import type { Metadata } from "next";

import { CatalogActiveFilters } from "@/components/catalog/catalog-active-filters";
import { CatalogFilters } from "@/components/catalog/catalog-filters";
import { CatalogMobileFilters } from "@/components/catalog/catalog-mobile-filters";
import { CatalogPagination } from "@/components/catalog/catalog-pagination";
import { CatalogProductResults } from "@/components/catalog/catalog-product-results";
import { CatalogSortSelect } from "@/components/catalog/catalog-sort-select";
import { CatalogViewToggle } from "@/components/catalog/catalog-view-toggle";
import { ProductSearch } from "@/components/product-search";
import {
  CATALOG_PAGE_SIZE,
  hasActiveCatalogFilters,
  parseCatalogParams,
} from "@/lib/catalog-params";
import { getCatalogPageData } from "@/lib/catalog/get-catalog-page";
import {
  getBrandsWithProductCounts,
  getCategoriesWithProductCounts,
} from "@/lib/catalog/queries";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const revalidate = 3600;

const CATALOG_TITLE = "Product catalog";
const CATALOG_DESCRIPTION =
  "Browse the full Total Health Supply medical product catalog.";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({
  searchParams,
}: PageProps): Promise<Metadata> {
  const params = parseCatalogParams(await searchParams);
  // Thin filter/sort/pagination variants: keep a single indexable catalog URL.
  const isDefaultCatalog =
    !hasActiveCatalogFilters(params) &&
    params.page === 1 &&
    params.sort === "title-asc" &&
    !params.cursor;

  return buildPageMetadata({
    title: CATALOG_TITLE,
    description: CATALOG_DESCRIPTION,
    path: "/products",
    noIndex: !isDefaultCatalog,
  });
}

export default async function ProductsPage({ searchParams }: PageProps) {
  const rawParams = await searchParams;
  const params = parseCatalogParams(rawParams);

  const [categories, brands, catalog] = await Promise.all([
    getCategoriesWithProductCounts(),
    getBrandsWithProductCounts(),
    getCatalogPageData(params, CATALOG_PAGE_SIZE),
  ]);

  const { products, total, totalPages, continueCursor, isDone } = catalog;
  const activeFilterCount =
    params.categories.length + params.brands.length + (params.stock ? 1 : 0);
  const showingFrom = total === 0 ? 0 : (params.page - 1) * CATALOG_PAGE_SIZE + 1;
  const showingTo = Math.min(params.page * CATALOG_PAGE_SIZE, total);

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10">
      <header className="border-b border-border pb-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="font-display text-3xl font-semibold text-ink">
              Product catalog
            </h1>
            <p className="mt-2 text-ink-secondary">
              {total.toLocaleString()} products across medical supply departments
            </p>
          </div>
          <div className="w-full max-w-md">
            <ProductSearch variant="header" />
          </div>
        </div>
      </header>

      <div className="mt-8 flex flex-col gap-8 lg:flex-row lg:items-start">
        <aside className="hidden w-64 shrink-0 lg:block">
          <div className="sticky top-24 rounded-lg border border-border bg-bg p-5">
            <CatalogFilters
              params={params}
              categories={categories}
              brands={brands}
            />
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-3">
              <p className="font-display text-sm text-ink-secondary">
                {total === 0
                  ? "No matching products"
                  : `Showing ${showingFrom.toLocaleString()}–${showingTo.toLocaleString()} of ${total.toLocaleString()}`}
              </p>
              <CatalogActiveFilters
                params={params}
                categories={categories}
                brands={brands}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <CatalogMobileFilters
                params={params}
                categories={categories}
                brands={brands}
                activeFilterCount={activeFilterCount}
              />
              <CatalogViewToggle params={params} />
              <CatalogSortSelect params={params} />
            </div>
          </div>

          <CatalogProductResults products={products} view={params.view} />

          {products.length === 0 && (
            <div className="py-16 text-center">
              <p className="font-display text-lg font-medium text-ink">
                {hasActiveCatalogFilters(params)
                  ? "No products match these filters"
                  : "No products found"}
              </p>
              <p className="mt-2 text-sm text-ink-secondary">
                {hasActiveCatalogFilters(params)
                  ? "Try removing a filter or broadening your selection."
                  : "Import may still be in progress."}
              </p>
            </div>
          )}

          <CatalogPagination
            params={params}
            page={params.page}
            totalPages={totalPages}
            continueCursor={continueCursor}
            isDone={isDone}
          />
        </div>
      </div>
    </div>
  );
}
