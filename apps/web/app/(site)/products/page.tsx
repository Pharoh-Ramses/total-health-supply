import type { Metadata } from "next";

import { CatalogActiveFilters } from "@/components/catalog/catalog-active-filters";
import { CatalogFilters } from "@/components/catalog/catalog-filters";
import { CatalogMobileFilters } from "@/components/catalog/catalog-mobile-filters";
import { CatalogPagination } from "@/components/catalog/catalog-pagination";
import { CatalogProductResults } from "@/components/catalog/catalog-product-results";
import { CatalogSortSelect } from "@/components/catalog/catalog-sort-select";
import { CatalogViewToggle } from "@/components/catalog/catalog-view-toggle";
import { JsonLdScript } from "@/components/json-ld";
import { ProductSearch } from "@/components/product-search";
import {
  CATALOG_PAGE_SIZE,
  hasActiveCatalogFilters,
  parseCatalogParams,
  type CatalogParams,
} from "@/lib/catalog-params";
import { getCatalogPageData } from "@/lib/catalog/get-catalog-page";
import {
  getBrandsWithProductCounts,
  getCategoriesWithProductCounts,
} from "@/lib/catalog/queries";
import type { BrandItem, CategoryItem } from "@/lib/catalog/types";
import { shopFrame } from "@/lib/shop-frame";
import { collectionPageJsonLd } from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { cn } from "@/lib/utils";

export const revalidate = 3600;

const CATALOG_TITLE = "Medical product catalog";
const CATALOG_DESCRIPTION =
  "Browse grouped medical and surgical products across 68,000+ SKUs for clinics and care facilities. Filter by department and brand with published pricing.";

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
    params.view === "grid" &&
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
  const showingFrom =
    total === 0 ? 0 : (params.page - 1) * CATALOG_PAGE_SIZE + 1;
  const showingTo = Math.min(params.page * CATALOG_PAGE_SIZE, total);
  const isDefaultCatalog =
    !hasActiveCatalogFilters(params) &&
    params.page === 1 &&
    params.sort === "title-asc" &&
    params.view === "grid" &&
    !params.cursor;

  return (
    <div className={cn(shopFrame, "py-6 lg:py-8")}>
      {isDefaultCatalog ? (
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

      <div className="lg:flex lg:items-start lg:gap-10 xl:gap-16">
        <aside
          aria-label="Filters"
          className="hidden w-60 shrink-0 lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:pb-6 lg:[scrollbar-width:thin]"
        >
          <CatalogFilters
            params={params}
            categories={categories}
            brands={brands}
          />
        </aside>

        <div className="min-w-0 flex-1">
          <div className="lg:hidden">
            <ProductSearch />
          </div>

          <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 lg:mt-0">
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-3xl">
                {scopeTitle(params, categories, brands)}
              </h1>
              <p className="mt-1 font-display text-sm tabular-nums text-ink-secondary">
                {total === 0
                  ? "No matching products"
                  : `${showingFrom.toLocaleString()}–${showingTo.toLocaleString()} of ${total.toLocaleString()} products`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <CatalogMobileFilters
                params={params}
                categories={categories}
                brands={brands}
                activeFilterCount={activeFilterCount}
              />
              <CatalogSortSelect params={params} />
              <CatalogViewToggle params={params} />
            </div>
          </div>

          <CatalogActiveFilters
            params={params}
            categories={categories}
            brands={brands}
          />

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

function scopeTitle(
  params: CatalogParams,
  categories: CategoryItem[],
  brands: BrandItem[],
): string {
  const [categorySlug] = params.categories;
  const [brandSlug] = params.brands;
  const category = categorySlug
    ? (categories.find((item) => item.slug === categorySlug)?.title ?? categorySlug)
    : null;
  const brand = brandSlug
    ? (brands.find((item) => item.slug === brandSlug)?.title ?? brandSlug)
    : null;
  if (category && brand) return `${brand} in ${category}`;
  return category ?? brand ?? "All products";
}
