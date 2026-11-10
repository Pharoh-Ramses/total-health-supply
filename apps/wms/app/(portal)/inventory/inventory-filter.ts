import type { SearchState } from "@/components/list-controls";

export const STOCK_VIEWS = [
  { id: "in_stock", label: "In stock" },
  { id: "reserved", label: "Reserved" },
  { id: "low", label: "Low" },
  { id: "out", label: "Out of stock" },
  { id: "all", label: "All products" },
] as const;

export const STATUSES = [
  { id: "active", label: "Active" },
  { id: "draft", label: "Draft" },
  { id: "archived", label: "Archived" },
] as const;

export type StockView = (typeof STOCK_VIEWS)[number]["id"];
export type LevelView = Exclude<StockView, "all">;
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
    view:
      STOCK_VIEWS.find((entry) => entry.id === first(params.view))?.id ??
      "in_stock",
    status: STATUSES.find((s) => s.id === first(params.status))?.id ?? null,
  };
}

export function inventoryHref(filter: InventoryFilter): string {
  const params = new URLSearchParams();
  if (filter.view !== "in_stock") params.set("view", filter.view);
  if (filter.search.trim() !== "") params.set("q", filter.search);
  if (filter.view === "all") {
    if (filter.searchBy === "sku") params.set("by", "sku");
    if (filter.status !== null) params.set("status", filter.status);
  }
  const query = params.toString();
  return query === "" ? "/inventory" : `/inventory?${query}`;
}
