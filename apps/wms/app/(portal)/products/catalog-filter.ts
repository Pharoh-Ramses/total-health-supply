export const CATALOG_MODES = [
  { id: "products", label: "Products" },
  { id: "skus", label: "All SKUs" },
] as const;

export const CATALOG_VIEWS = [
  { id: "active", label: "Active" },
  { id: "draft", label: "Drafts" },
  { id: "archived", label: "Archived" },
  { id: "all", label: "All" },
] as const;

export const FACETS = {
  website: {
    param: "website",
    label: "Website",
    options: [
      { id: "listed", label: "On website" },
      { id: "hidden", label: "Hidden" },
    ],
  },
  stock: {
    param: "stock",
    label: "Stock",
    options: [
      { id: "in_stock", label: "In stock" },
      { id: "low", label: "Low stock" },
      { id: "out", label: "Out of stock" },
    ],
  },
  distribution: {
    param: "dist",
    label: "Distribution",
    options: [
      { id: "otc", label: "OTC" },
      { id: "provider_only", label: "Provider only" },
      { id: "restricted", label: "Restricted" },
      { id: "unclassified", label: "Unclassified" },
    ],
  },
  photo: {
    param: "photo",
    label: "Photo",
    options: [
      { id: "with", label: "Has photo" },
      { id: "without", label: "No photo" },
    ],
  },
} as const;

export const PAGE_SIZES = [25, 50, 100] as const;

type Facets = typeof FACETS;
export type FacetKey = keyof Facets;
type FacetValue<K extends FacetKey> = Facets[K]["options"][number]["id"];
export const FACET_KEYS = Object.keys(FACETS) as FacetKey[];

export type CatalogMode = (typeof CATALOG_MODES)[number]["id"];
export type CatalogView = (typeof CATALOG_VIEWS)[number]["id"];

export type CatalogFilter = {
  mode: CatalogMode;
  search: string;
  searchBy: "name" | "sku";
  view: CatalogView;
  category: string | null;
  size: (typeof PAGE_SIZES)[number];
} & { [K in FacetKey]: FacetValue<K> | null };

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

function facet<K extends FacetKey>(key: K, raw: string): FacetValue<K> | null {
  const options: ReadonlyArray<{ id: string }> = FACETS[key].options;
  const match = options.find((option) => option.id === raw);
  return match ? (match.id as FacetValue<K>) : null;
}

export function parseCatalogFilter(params: RawParams): CatalogFilter {
  const view = CATALOG_VIEWS.find((entry) => entry.id === first(params.view));
  const size = PAGE_SIZES.find((entry) => String(entry) === first(params.size));
  const rawWebsite = first(params[FACETS.website.param]);
  return {
    mode: first(params.mode) === "skus" ? "skus" : "products",
    search: first(params.q),
    searchBy: first(params.by) === "sku" ? "sku" : "name",
    view: view?.id ?? "active",
    category: first(params.category) || null,
    size: size ?? 50,
    website: facet(
      "website",
      rawWebsite === "published" ? "listed" : rawWebsite,
    ),
    stock: facet("stock", first(params[FACETS.stock.param])),
    distribution: facet(
      "distribution",
      first(params[FACETS.distribution.param]),
    ),
    photo: facet("photo", first(params[FACETS.photo.param])),
  };
}

export function catalogHref(filter: CatalogFilter): string {
  const params = new URLSearchParams();
  if (filter.mode === "skus") params.set("mode", "skus");
  if (filter.search.trim() !== "") params.set("q", filter.search);
  if (filter.searchBy === "sku") params.set("by", "sku");
  if (filter.view !== "active") params.set("view", filter.view);
  for (const key of FACET_KEYS) {
    const value = filter[key];
    if (value !== null) params.set(FACETS[key].param, value);
  }
  if (filter.category !== null) params.set("category", filter.category);
  if (filter.size !== 50) params.set("size", String(filter.size));
  const query = params.toString();
  return query === "" ? "/products" : `/products?${query}`;
}

export function hasRefinements(filter: CatalogFilter): boolean {
  return (
    filter.category !== null || FACET_KEYS.some((key) => filter[key] !== null)
  );
}

export function cleared(filter: CatalogFilter): CatalogFilter {
  return {
    ...filter,
    category: null,
    website: null,
    stock: null,
    distribution: null,
    photo: null,
  };
}
