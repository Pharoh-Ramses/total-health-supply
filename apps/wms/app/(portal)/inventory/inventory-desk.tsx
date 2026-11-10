"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { api } from "@ths/backend/api";
import { ChipSelect, SearchBox, Segmented } from "@/components/list-controls";
import { Stat } from "@/components/panels";
import { StockBadge, StockMeter } from "@/components/stock";
import { SyncPanel } from "@/components/sync-panel";
import {
  LoadMore,
  PageHeader,
  ProductStatusBadge,
  primaryButton,
  secondaryButton,
} from "@/components/ui";

import {
  STATUSES,
  STOCK_VIEWS,
  inventoryHref,
  parseInventoryFilter,
  type InventoryFilter,
  type LevelView,
  type StockView,
} from "./inventory-filter";
import { AddStock } from "./add-stock";

type Row = FunctionReturnType<
  typeof api.inventory.inventoryPage
>["page"][number];
type Summary = FunctionReturnType<typeof api.inventory.stockSummary>;
type Live = {
  results: Row[];
  status: "LoadingFirstPage" | "CanLoadMore" | "LoadingMore" | "Exhausted";
  loadMore: (count: number) => void;
};

const PAGE = 50;

function useRows(filter: InventoryFilter, search: string): Live {
  const catalog = filter.view === "all";
  const searching = !catalog && search.trim() !== "";
  const levelView = filter.view === "all" ? "in_stock" : filter.view;
  const all = usePaginatedQuery(
    api.inventory.inventoryPage,
    catalog
      ? { search, searchBy: filter.searchBy, view: filter.status ?? "all" }
      : "skip",
    { initialNumItems: PAGE },
  );
  const levels = usePaginatedQuery(
    api.inventory.stockPage,
    !catalog && !searching ? { view: levelView } : "skip",
    { initialNumItems: PAGE },
  );
  const found = useQuery(
    api.inventory.stockSearch,
    searching ? { view: levelView, search: search.trim() } : "skip",
  );
  if (catalog) return all;
  if (!searching) return levels;
  return {
    results: found?.rows ?? [],
    status: found === undefined ? "LoadingFirstPage" : "Exhausted",
    loadMore: () => {},
  };
}

export function InventoryDesk() {
  const params = useSearchParams();
  const [filter, setFilter] = useState(() =>
    parseInventoryFilter(Object.fromEntries(params)),
  );
  const search = useDeferredValue(filter.search);
  const live = useRows(filter, search);
  const summary = useQuery(api.inventory.stockSummary, {});
  const [adding, setAdding] = useState(false);
  const loading = live.status === "LoadingFirstPage";
  const [held, setHeld] = useState<{ view: StockView; rows: Row[] } | null>(
    null,
  );
  if (!loading && (held?.rows !== live.results || held.view !== filter.view))
    setHeld({ view: filter.view, rows: live.results });
  const rows = loading
    ? held?.view === filter.view
      ? held.rows
      : null
    : live.results;
  const catalog = filter.view === "all";

  function update(change: Partial<InventoryFilter>) {
    const next = { ...filter, ...change };
    setFilter(next);
    window.history.replaceState(null, "", inventoryHref(next));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        actions={
          <>
            <Link className={secondaryButton} href="/receiving">
              Receive a delivery
            </Link>
            <button
              type="button"
              className={primaryButton}
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              {adding ? "Close" : "Add stock"}
            </button>
          </>
        }
      >
        What is on the shelves in the warehouse. Free is what is left after
        orders reserve their units.
      </PageHeader>

      {adding ? <AddStock /> : null}

      <StockSummary summary={summary} />

      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Segmented
            label="Stock view"
            options={STOCK_VIEWS.map((entry) => ({
              ...entry,
              count:
                entry.id === "all" || summary === undefined
                  ? null
                  : VIEW_TALLY[entry.id](summary).products,
            }))}
            value={filter.view}
            onChange={(view) => update({ view })}
          />
          <SearchBox
            filter={catalog ? filter : { search: filter.search }}
            label="Search name or SKU"
            onChange={update}
          />
        </div>
        {filter.view === "all" ? (
          <div
            role="group"
            aria-label="Filters"
            className="flex flex-wrap items-center gap-2"
          >
            <ChipSelect
              label="Status"
              options={STATUSES}
              value={filter.status}
              onChange={(status) => update({ status })}
            />
          </div>
        ) : (
          <p className="font-display text-sm text-ink-secondary">
            {VIEW_NOTE[filter.view]}
          </p>
        )}
      </div>

      {rows === null || rows.length > 0 ? (
        <div
          aria-busy={loading}
          className={`overflow-x-auto transition-opacity duration-150 ${loading && rows ? "opacity-60" : ""}`}
        >
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">
              {STOCK_VIEWS.find((entry) => entry.id === filter.view)?.label}
            </caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Product
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium sm:table-cell"
                >
                  SKU
                </th>
                <th
                  scope="col"
                  className="hidden whitespace-nowrap py-2.5 pr-4 text-right font-medium sm:table-cell"
                >
                  On hand
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 text-right font-medium sm:table-cell"
                >
                  Reserved
                </th>
                <th
                  scope="col"
                  className="py-2.5 pr-4 text-right font-medium sm:pr-6"
                >
                  Free
                </th>
                <th
                  scope="col"
                  className="hidden whitespace-nowrap py-2.5 text-right font-medium lg:table-cell"
                >
                  Low at
                </th>
              </tr>
            </thead>
            <tbody>
              {rows === null ? (
                <SkeletonRows />
              ) : (
                rows.map((row) => <StockRow key={row.skuId} row={row} />)
              )}
            </tbody>
          </table>
        </div>
      ) : live.status === "Exhausted" ? (
        <EmptyResult filter={filter} onChange={update} />
      ) : (
        <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm text-ink-secondary">
          <p>Nothing matched in the products read so far.</p>
          <div className="mt-3 flex justify-center">
            <LoadMore status={live.status} onMore={() => live.loadMore(PAGE)} />
          </div>
        </div>
      )}

      {rows !== null && rows.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 font-display text-sm">
          <p className="tabular-nums text-muted" aria-live="polite">
            {rows.length.toLocaleString()}{" "}
            {rows.length === 1 ? "product" : "products"}
            {live.status === "Exhausted" ? "" : " so far"}
          </p>
          <LoadMore status={live.status} onMore={() => live.loadMore(PAGE)} />
        </div>
      ) : null}

      <SyncPanel source="qbo" />
    </div>
  );
}

const VIEW_TALLY: Record<LevelView, (summary: Summary) => Summary["inStock"]> =
  {
    in_stock: (summary) => summary.inStock,
    reserved: (summary) => summary.reserved,
    low: (summary) => summary.low,
    out: (summary) => summary.out,
  };

const VIEW_NOTE: Record<LevelView, string> = {
  in_stock: "Every product with units on hand, most first.",
  reserved: "Products with units claimed by orders, most reserved first.",
  low: "Products whose free stock is at or under their low-stock threshold.",
  out: "Products that have a stock record and nothing on hand.",
};

function StockSummary({ summary }: { summary: Summary | undefined }) {
  const figures = [
    {
      label: "Units on hand",
      tally: summary?.inStock,
      value: summary?.inStock.units,
    },
    {
      label: "Products in stock",
      tally: summary?.inStock,
      value: summary?.inStock.products,
    },
    {
      label: "Reserved units",
      tally: summary?.reserved,
      value: summary?.reserved.units,
    },
    { label: "Low stock", tally: summary?.low, value: summary?.low.products },
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-lg border border-border px-5 py-4 font-display sm:grid-cols-4">
      {figures.map(({ label, tally, value }) => (
        <Stat
          key={label}
          label={label}
          value={
            tally === undefined || value === undefined ? (
              <span className="inline-block h-5 w-14 animate-pulse rounded-sm bg-surface-raised align-middle" />
            ) : (
              `${value.toLocaleString()}${tally.complete ? "" : "+"}`
            )
          }
        />
      ))}
    </dl>
  );
}

function StockRow({ row }: { row: Row }) {
  return (
    <tr className="relative border-b border-border hover:bg-surface">
      <td className="py-2.5 pr-4">
        <Link
          href={`/inventory/${row.skuId}`}
          className="line-clamp-2 font-medium text-ink after:absolute after:inset-0 hover:text-primary"
        >
          {row.title}
        </Link>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <span className="tabular-nums sm:hidden">{row.sku}</span>
          <span className="tabular-nums sm:hidden">
            {row.onHand.toLocaleString()} on hand
            {row.reserved > 0
              ? ` · ${row.reserved.toLocaleString()} reserved`
              : ""}
          </span>
          {row.status !== "active" ? (
            <ProductStatusBadge status={row.status} />
          ) : null}
          <Link
            href={`/products/${row.skuId}`}
            className="relative z-10 text-muted underline-offset-2 hover:text-primary hover:underline"
          >
            Product page
          </Link>
        </div>
      </td>
      <td className="hidden whitespace-nowrap pr-4 tabular-nums text-ink-secondary sm:table-cell">
        {row.sku}
      </td>
      <td className="hidden pr-4 text-right tabular-nums text-ink-secondary sm:table-cell">
        {row.onHand.toLocaleString()}
      </td>
      <td
        className={`hidden pr-4 text-right tabular-nums sm:table-cell ${row.reserved > 0 ? "text-ink" : "text-muted"}`}
      >
        {row.reserved.toLocaleString()}
      </td>
      <td className="py-2.5 pr-4 sm:pr-6">
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-2">
            <StockBadge level={row} />
            <span
              className={`tabular-nums ${row.available > 0 ? "font-semibold text-ink" : "text-muted"}`}
            >
              {row.available.toLocaleString()}
            </span>
          </div>
          <StockMeter level={row} />
        </div>
      </td>
      <td className="hidden whitespace-nowrap text-right tabular-nums text-ink-secondary lg:table-cell">
        {row.lowStockThreshold === null ? (
          <span className="text-muted">Not set</span>
        ) : (
          row.lowStockThreshold.toLocaleString()
        )}
      </td>
    </tr>
  );
}

function SkeletonRows() {
  return Array.from({ length: 8 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-3 pr-4">
        <div className="animate-pulse space-y-1.5">
          <div className="h-3.5 w-64 max-w-[50vw] rounded-sm bg-surface-raised" />
          <div className="h-3 w-24 rounded-sm bg-surface" />
        </div>
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="h-3.5 w-20 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="ml-auto h-3.5 w-8 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="ml-auto h-3.5 w-8 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="pr-4 sm:pr-6">
        <div className="ml-auto h-3.5 w-10 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden lg:table-cell">
        <div className="ml-auto h-3.5 w-8 animate-pulse rounded-sm bg-surface" />
      </td>
    </tr>
  ));
}

const EMPTY_VIEW: Record<
  LevelView,
  { title: string; detail: string; noun: string }
> = {
  in_stock: {
    noun: "No product in stock",
    title: "Nothing is on the shelves yet.",
    detail: "Add stock to a product to see it here.",
  },
  reserved: {
    noun: "No reserved product",
    title: "No units are reserved for orders.",
    detail: "Orders reserve free stock when they are accepted.",
  },
  low: {
    noun: "No low-stock product",
    title: "No product is at or under its low-stock threshold.",
    detail:
      "Set a threshold under Product details on a product page to watch it here.",
  },
  out: {
    noun: "No out-of-stock product",
    title: "No stocked product has run out.",
    detail: "A product shows here once its last units leave.",
  },
};

function EmptyResult({
  filter,
  onChange,
}: {
  filter: InventoryFilter;
  onChange: (change: Partial<InventoryFilter>) => void;
}) {
  const box =
    "rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm";
  const query = filter.search.trim();
  if (filter.view !== "all") {
    const { title, detail, noun } = EMPTY_VIEW[filter.view];
    if (query === "") {
      return (
        <div className={box}>
          <p className="text-ink">{title}</p>
          <p className="mt-1 text-ink-secondary">{detail}</p>
        </div>
      );
    }
    return (
      <div className={box}>
        <p className="text-ink">
          {noun} matches &ldquo;{query}&rdquo;.
        </p>
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            className={secondaryButton}
            onClick={() => onChange({ view: "all" })}
          >
            Search all products
          </button>
        </div>
      </div>
    );
  }
  const status = STATUSES.find((entry) => entry.id === filter.status);
  const scope = status ? `${status.label.toLowerCase()} ` : "";
  const other = filter.searchBy === "name" ? "sku" : "name";
  if (query === "" && !status) {
    return (
      <div className={box}>
        <p className="text-ink">No products yet.</p>
        <p className="mt-1 text-ink-secondary">
          Stock is tracked for every product.{" "}
          <Link
            href="/products"
            className="text-primary underline-offset-2 hover:underline"
          >
            Add or import products
          </Link>{" "}
          to start.
        </p>
      </div>
    );
  }
  return (
    <div className={box}>
      <p className="text-ink">
        {query === ""
          ? `No ${scope}products.`
          : `No ${scope}products ${filter.searchBy === "sku" ? "have a SKU starting with" : "match"} “${query}”.`}
      </p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {query !== "" ? (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => onChange({ searchBy: other })}
          >
            Search by {other === "sku" ? "SKU" : "name"} instead
          </button>
        ) : null}
        {status ? (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => onChange({ status: null })}
          >
            Include every status
          </button>
        ) : null}
      </div>
    </div>
  );
}
