import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  CatalogActiveFilters,
  catalogFilterChips,
} from "@/components/catalog/catalog-active-filters";
import { CatalogFilters } from "@/components/catalog/catalog-filters";
import { CatalogMobileFilters } from "@/components/catalog/catalog-mobile-filters";
import { CatalogPagination } from "@/components/catalog/catalog-pagination";
import { CatalogProductResults } from "@/components/catalog/catalog-product-results";
import { CatalogSortSelect } from "@/components/catalog/catalog-sort-select";
import { CatalogViewToggle } from "@/components/catalog/catalog-view-toggle";
import { JsonLdScript } from "@/components/json-ld";
import { ProductSearch } from "@/components/product-search";
import { ZoneLink } from "@/components/zone-link";
import {
  buildCatalogUrl,
  CATALOG_PAGE_SIZE,
  clearCatalogFilters,
  hasActiveCatalogFilters,
  humanizeSlug,
  parseCatalogParams,
  type CatalogParams,
} from "@/lib/catalog-params";
import { getCatalogPageData } from "@/lib/catalog/get-catalog-page";
import { getCatalogFacets } from "@/lib/catalog/queries";
import type { BrandItem, CategoryItem } from "@/lib/catalog/types";
import { shopFrame } from "@/lib/shop-frame";
import { collectionPageJsonLd } from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { cn } from "@/lib/utils";

export const revalidate = 3600;

const CATALOG_TITLE = "Medical product catalog";
const CATALOG_DESCRIPTION =
  "Browse 68,000+ medical and surgical SKUs for clinics and care facilities. Filter by department and brand with published pricing.";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function isDefaultCatalogView(params: CatalogParams) {
  return (
    !hasActiveCatalogFilters(params) &&
    params.page === 1 &&
    params.sort === "title-asc" &&
    params.view === "grid" &&
    !params.cursor
  );
}

export async function generateMetadata({
  searchParams,
}: PageProps): Promise<Metadata> {
  const params = parseCatalogParams(await searchParams);

  return buildPageMetadata({
    title: CATALOG_TITLE,
    description: CATALOG_DESCRIPTION,
    path: "/products",
    noIndex: !isDefaultCatalogView(params),
  });
}

export default async function ProductsPage({ searchParams }: PageProps) {
  const params = parseCatalogParams(await searchParams);

  const [{ categories, brands, exactCounts }, catalog] = await Promise.all([
    getCatalogFacets({
      categorySlug: params.categories[0],
      brandSlug: params.brands[0],
    }),
    getCatalogPageData(params, CATALOG_PAGE_SIZE),
  ]);

  const { products, total, totalPages, paging } = catalog;

  if (
    paging === "offset" &&
    !catalog.failed &&
    total > 0 &&
    params.page > totalPages
  ) {
    redirect(buildCatalogUrl(params, { page: totalPages, cursor: null }));
  }

  const activeFilterCount =
    params.categories.length + params.brands.length + (params.stock ? 1 : 0);
  const filtered = hasActiveCatalogFilters(params);
  const showingFrom = (params.page - 1) * CATALOG_PAGE_SIZE + 1;
  const showingTo = showingFrom + products.length - 1;
  const knownTotal =
    params.page === 1 && catalog.isDone ? products.length : Math.max(total, showingTo);
  const summary =
    products.length === 0
      ? filtered
        ? "No matching products"
        : null
      : params.page === 1 && products.length >= knownTotal
        ? `${knownTotal.toLocaleString()} ${knownTotal === 1 ? "product" : "products"}`
        : `${showingFrom.toLocaleString()}–${showingTo.toLocaleString()} of ${knownTotal.toLocaleString()} products`;

  return (
    <div className={cn(shopFrame, "py-6 lg:py-8")}>
      {isDefaultCatalogView(params) ? (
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

      <div className="lg:flex lg:items-start lg:gap-10 xl:gap-14">
        <aside
          aria-label="Filters"
          className="hidden w-64 shrink-0 lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:pb-6 lg:[scrollbar-width:thin]"
        >
          <a
            href="#catalog-results"
            className="sr-only focus:not-sr-only focus:m-0.5 focus:mb-3 focus:inline-flex focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:font-display focus:text-sm focus:font-medium focus:text-bg"
          >
            Skip to products
          </a>
          <CatalogFilters
            params={params}
            categories={categories}
            brands={brands}
            exactCounts={exactCounts}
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
              {summary && (
                <p
                  className="mt-1 font-display text-sm tabular-nums text-ink-secondary"
                  aria-live="polite"
                >
                  {summary}
                </p>
              )}
            </div>

            <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
              <CatalogMobileFilters
                params={params}
                categories={categories}
                brands={brands}
                exactCounts={exactCounts}
                activeFilterCount={activeFilterCount}
              />
              <CatalogSortSelect params={params} className="min-w-0 flex-1 sm:flex-none" />
              <CatalogViewToggle params={params} className="shrink-0" />
            </div>
          </div>

          <CatalogActiveFilters
            params={params}
            categories={categories}
            brands={brands}
            className="mt-4"
          />

          <section
            id="catalog-results"
            tabIndex={-1}
            aria-label="Products"
            data-catalog-results
            className="mt-6 scroll-mt-28 focus:outline-none"
          >
            <CatalogProductResults products={products} view={params.view} />

            {products.length === 0 && (
              <EmptyResults
                params={params}
                categories={categories}
                brands={brands}
                failed={catalog.failed}
              />
            )}
          </section>

          <CatalogPagination
            params={params}
            page={params.page}
            totalPages={totalPages}
            paging={paging}
            continueCursor={catalog.continueCursor}
            prevCursor={catalog.prevCursor}
          />
        </div>
      </div>
    </div>
  );
}

function EmptyResults({
  params,
  categories,
  brands,
  failed,
}: {
  params: CatalogParams;
  categories: CategoryItem[];
  brands: BrandItem[];
  failed: boolean;
}) {
  const filtered = hasActiveCatalogFilters(params);
  const chips = catalogFilterChips(params, categories, brands);
  const outOfRange = params.page > 1 || Boolean(params.cursor);

  return (
    <div className="rounded-xl border border-dashed border-border-strong bg-surface/60 px-6 py-14 text-center">
      <p className="font-display text-lg font-semibold text-ink">
        {failed
          ? "The catalog didn’t load"
          : filtered
            ? "No products match these filters"
            : outOfRange
              ? "This page is past the end of the catalog"
              : "No products to show yet"}
      </p>
      <p className="mx-auto mt-2 max-w-md text-pretty font-display text-sm text-ink-secondary">
        {failed
          ? "Something went wrong reaching the catalog. Try again in a moment, or search by product name or SKU."
          : filtered
            ? chips.length > 1
              ? "Nothing is listed under all of these filters at once. Remove one to widen the results."
              : "Try a different filter, or search by product name or SKU."
            : outOfRange
              ? "Return to the first page to see available products."
              : "Search by product name or SKU, or ask us to help find an item."}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {filtered && chips.length > 1
          ? chips.map((chip) => (
              <Link
                key={chip.key}
                href={chip.href}
                className="inline-flex h-10 items-center rounded-md border border-border bg-bg px-4 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
              >
                Remove {chip.label}
              </Link>
            ))
          : null}
        {filtered ? (
          <Link
            href={clearCatalogFilters(params)}
            className="inline-flex h-10 items-center rounded-md bg-primary px-4 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
          >
            {chips.length > 1 ? "Clear all filters" : "Show all products"}
          </Link>
        ) : failed || outOfRange ? (
          <Link
            href={failed ? buildCatalogUrl(params) : "/products"}
            className="inline-flex h-10 items-center rounded-md bg-primary px-4 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
          >
            {failed ? "Try again" : "Go to the first page"}
          </Link>
        ) : (
          <Link
            href="/search"
            className="inline-flex h-10 items-center rounded-md bg-primary px-4 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
          >
            Search products
          </Link>
        )}
        <ZoneLink href="/request-a-quote" className="px-4 py-2 text-sm font-medium text-primary underline">
          Request a quote
        </ZoneLink>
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
    ? (categories.find((item) => item.slug === categorySlug)?.title ??
      humanizeSlug(categorySlug))
    : null;
  const brand = brandSlug
    ? (brands.find((item) => item.slug === brandSlug)?.title ??
      humanizeSlug(brandSlug))
    : null;
  if (category && brand) return `${brand} in ${category}`;
  return category ?? brand ?? "All products";
}
