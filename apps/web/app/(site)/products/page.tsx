import type { Metadata } from "next";

import { CatalogActiveFilters } from "@/components/catalog/catalog-active-filters";
import { CatalogFilters } from "@/components/catalog/catalog-filters";
import { CatalogMobileFilters } from "@/components/catalog/catalog-mobile-filters";
import { CatalogPagination } from "@/components/catalog/catalog-pagination";
import { CatalogProductResults } from "@/components/catalog/catalog-product-results";
import { CatalogSortSelect } from "@/components/catalog/catalog-sort-select";
import { CatalogViewToggle } from "@/components/catalog/catalog-view-toggle";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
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
import { collectionPageJsonLd } from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const revalidate = 3600;

const CATALOG_TITLE = "Medical product catalog";
const CATALOG_DESCRIPTION =
  "Browse 68,000+ medical and surgical SKUs for clinics and care facilities. Filter by department, brand, and stock status with published pricing.";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({
  searchParams,
}: PageProps): Promise<Metadata> {
  const params = parseCatalogParams(await searchParams);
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
  const isDefaultCatalog =
    !hasActiveCatalogFilters(params) &&
    params.page === 1 &&
    params.sort === "title-asc" &&
    !params.cursor;

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:py-12">
      {isDefaultCatalog && products.length > 0 ? (
        <JsonLdScript
          data={collectionPageJsonLd({
            name: CATALOG_TITLE,
            description: CATALOG_DESCRIPTION,
            path: "/products",
            items: products.map((product) => ({
              name: product.title,
              path: `/products/${product.slug}`,
              image: product.imageUrl,
            })),
          })}
        />
      ) : null}

      <Breadcrumbs
        items={[
          { name: "Home", href: "/" },
          { name: "Catalog" },
        ]}
      />

      <PageHeader
        eyebrow="Catalog"
        title="Product catalog"
        description={`${total.toLocaleString()} products across medical supply departments. Search by name or SKU, then filter by stock and brand.`}
      >
        <ProductSearch variant="header" />
      </PageHeader>

      <div className="mt-8 flex flex-col gap-8 lg:flex-row lg:items-start">
        <aside className="hidden w-64 shrink-0 lg:block">
          <div className="sticky top-24 rounded-xl border border-border bg-bg p-5 shadow-[var(--shadow-dropdown)]/40">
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

          <section aria-label="Product results" className="mt-6">
            <CatalogProductResults products={products} view={params.view} />
          </section>

          {products.length === 0 && (
            <div className="rounded-xl border border-dashed border-border bg-surface/60 px-6 py-16 text-center">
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
