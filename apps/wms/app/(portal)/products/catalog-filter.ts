export const CATALOG_VIEWS = [
  { id: "active", label: "Active" },
  { id: "draft", label: "Drafts" },
  { id: "archived", label: "Archived" },
  { id: "all", label: "All" },
] as const;

export type CatalogView = (typeof CATALOG_VIEWS)[number]["id"];

export type CatalogFilter = {
  search: string;
  searchBy: "name" | "sku";
  view: CatalogView;
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function parseCatalogFilter(params: RawParams): CatalogFilter {
  const view = CATALOG_VIEWS.find((entry) => entry.id === first(params.view));
  return {
    search: first(params.q),
    searchBy: first(params.by) === "sku" ? "sku" : "name",
    view: view?.id ?? "active",
  };
}

export function catalogHref(filter: CatalogFilter): string {
  const params = new URLSearchParams();
  if (filter.search.trim() !== "") params.set("q", filter.search);
  if (filter.searchBy === "sku") params.set("by", "sku");
  if (filter.view !== "active") params.set("view", filter.view);
  const query = params.toString();
  return query === "" ? "/products" : `/products?${query}`;
}
