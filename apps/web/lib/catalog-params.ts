import type { StockStatus } from "@/lib/catalog/types";

export const CATALOG_PAGE_SIZE = 48;

export const CATALOG_SORT_OPTIONS = [
  { value: "title-asc", label: "Name: A to Z", short: "A–Z" },
  { value: "title-desc", label: "Name: Z to A", short: "Z–A" },
  { value: "price-asc", label: "Price: low to high", short: "Price ↑" },
  { value: "price-desc", label: "Price: high to low", short: "Price ↓" },
] as const;

export type CatalogSort = (typeof CATALOG_SORT_OPTIONS)[number]["value"];

export type CatalogView = "list" | "grid";

export type CatalogParams = {
  categories: string[];
  brands: string[];
  stock: StockStatus | null;
  sort: CatalogSort;
  view: CatalogView;
  page: number;
  cursor: string | null;
};

const VALID_SORT = new Set<CatalogSort>(
  CATALOG_SORT_OPTIONS.map((option) => option.value),
);

function parseList(value: string | string[] | undefined): string[] {
  const raw = Array.isArray(value) ? value.join(",") : (value ?? "");
  return [
    ...new Set(
      raw
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

export function parseCatalogParams(
  searchParams: Record<string, string | string[] | undefined>,
): CatalogParams {
  const page = Math.max(1, Number(searchParams.page ?? 1) || 1);
  const sortParam = String(searchParams.sort ?? "title-asc");
  const sort = VALID_SORT.has(sortParam as CatalogSort)
    ? (sortParam as CatalogSort)
    : "title-asc";

  const viewParam = String(searchParams.view ?? "grid");

  return {
    categories: parseList(searchParams.category).slice(0, 1),
    brands: parseList(searchParams.brand).slice(0, 1),
    stock: null,
    sort,
    view: viewParam === "list" ? "list" : "grid",
    page,
    cursor: searchParams.cursor ? String(searchParams.cursor) : null,
  };
}

export function buildCatalogUrl(
  params: CatalogParams,
  overrides: Partial<CatalogParams> = {},
): string {
  const next: CatalogParams = {
    ...params,
    ...overrides,
    page: overrides.page ?? params.page,
    cursor: overrides.cursor === undefined ? params.cursor : overrides.cursor,
  };

  const query = new URLSearchParams();

  if (next.categories.length > 0) {
    query.set("category", next.categories.join(","));
  }
  if (next.brands.length > 0) {
    query.set("brand", next.brands.join(","));
  }
  if (next.stock) {
    query.set("stock", next.stock);
  }
  if (next.sort !== "title-asc") {
    query.set("sort", next.sort);
  }
  if (next.view === "list") {
    query.set("view", "list");
  }
  if (next.page > 1) {
    query.set("page", String(next.page));
  }
  if (next.cursor) {
    query.set("cursor", next.cursor);
  }

  const qs = query.toString();
  return qs ? `/products?${qs}` : "/products";
}

export function toggleCatalogSlug(
  params: CatalogParams,
  key: "categories" | "brands",
  slug: string,
): string {
  const current = params[key][0];
  const next = current === slug ? [] : [slug];

  return buildCatalogUrl(params, { [key]: next, page: 1, cursor: null });
}

export function clearCatalogFilters(params: CatalogParams): string {
  return buildCatalogUrl({
    categories: [],
    brands: [],
    stock: null,
    sort: params.sort,
    view: params.view,
    page: 1,
    cursor: null,
  });
}

export function hasActiveCatalogFilters(params: CatalogParams): boolean {
  return (
    params.categories.length > 0 ||
    params.brands.length > 0 ||
    params.stock != null
  );
}

const HIDDEN_FACET_SLUG = /^(uncategori[sz]ed|.*-filter-group)$/i;

export function isBrowsableFacetSlug(slug: string): boolean {
  return !HIDDEN_FACET_SLUG.test(slug);
}

export function humanizeSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
