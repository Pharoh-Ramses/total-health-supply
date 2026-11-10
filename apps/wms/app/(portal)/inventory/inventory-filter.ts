import type { SearchState } from "@/components/list-controls";

export const STOCK_VIEWS = [
  { id: "all", label: "All stock" },
  { id: "low", label: "Low stock" },
] as const;

export const STATUSES = [
  { id: "active", label: "Active" },
  { id: "draft", label: "Draft" },
  { id: "archived", label: "Archived" },
] as const;

type StockView = (typeof STOCK_VIEWS)[number]["id"];
type Status = (typeof STATUSES)[number]["id"];

export type InventoryFilter = SearchState & {
  view: StockView;
  status: Status | null;
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function parseInventoryFilter(params: RawParams): InventoryFilter {
  return {
    search: first(params.q),
    searchBy: first(params.by) === "sku" ? "sku" : "name",
    view: first(params.view) === "low" ? "low" : "all",
    status: STATUSES.find((s) => s.id === first(params.status))?.id ?? null,
  };
}

export function inventoryHref(filter: InventoryFilter): string {
  const params = new URLSearchParams();
  if (filter.view === "low") params.set("view", "low");
  else {
    if (filter.search.trim() !== "") params.set("q", filter.search);
    if (filter.searchBy === "sku") params.set("by", "sku");
    if (filter.status !== null) params.set("status", filter.status);
  }
  const query = params.toString();
  return query === "" ? "/inventory" : `/inventory?${query}`;
}
