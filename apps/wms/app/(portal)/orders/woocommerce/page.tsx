"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { api } from "@ths/backend/api";
import { SearchBox } from "@/components/list-controls";
import { OrdersSwitch } from "@/components/orders-switch";
import { SyncPanel } from "@/components/sync-panel";
import {
  Badge,
  LoadMore,
  PageHeader,
  Tabs,
  money,
  secondaryButton,
} from "@/components/ui";

type Row = FunctionReturnType<typeof api.wooOrders.page>["page"][number];

const PAGE = 50;
const BASE = "/orders/woocommerce";

function href(status: string | null, search: string): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (search.trim() !== "") params.set("q", search);
  const query = params.toString();
  return query === "" ? BASE : `${BASE}?${query}`;
}

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

export default function WooOrdersPage() {
  const params = useSearchParams();
  const status = params.get("status");
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const query = useDeferredValue(search);
  const counts = useQuery(api.wooOrders.statusCounts, {});
  const live = usePaginatedQuery(
    api.wooOrders.page,
    {
      ...(status ? { status } : {}),
      ...(query.trim() !== "" ? { search: query } : {}),
    },
    { initialNumItems: PAGE },
  );
  const loading = live.status === "LoadingFirstPage";
  const [held, setHeld] = useState<Row[] | null>(null);
  if (!loading && held !== live.results) setHeld(live.results);
  const rows = loading ? held : live.results;

  function onSearch(next: string) {
    setSearch(next);
    window.history.replaceState(null, "", href(status, next));
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Orders">
        Every order placed on the THS website, read from WooCommerce. These
        orders are history. They do not reserve stock or enter fulfillment.
      </PageHeader>
      <OrdersSwitch current="woocommerce" />
      <SyncPanel source="wooOrders" />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          label="Order status"
          items={[
            {
              href: href(null, search),
              label: "All",
              active: status === null,
              count: counts?.total ?? null,
            },
            ...(counts?.statuses ?? []).map((entry) => ({
              href: href(entry.value, search),
              label: entry.label,
              active: entry.value === status,
              count: entry.count,
            })),
          ]}
        />
        <SearchBox
          filter={{ search }}
          onChange={(change) => onSearch(change.search ?? "")}
          label="Order number, email, or customer"
        />
      </div>

      {rows === null || rows.length > 0 ? (
        <div
          aria-busy={loading}
          className={`overflow-x-auto transition-opacity duration-150 ${loading && rows ? "opacity-60" : ""}`}
        >
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">WooCommerce orders</caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Order
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium md:table-cell"
                >
                  Customer
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 text-right font-medium sm:table-cell"
                >
                  Items
                </th>
                <th scope="col" className="py-2.5 pr-4 text-right font-medium">
                  Total
                </th>
                <th scope="col" className="py-2.5 font-medium">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rows === null ? (
                <SkeletonRows />
              ) : (
                rows.map((row) => <OrderRow key={row._id} row={row} />)
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyResult
          search={query}
          filtered={status !== null}
          onClear={() => onSearch("")}
        />
      )}

      {rows !== null && rows.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 font-display text-sm">
          <p className="tabular-nums text-muted" aria-live="polite">
            {rows.length.toLocaleString()}{" "}
            {rows.length === 1 ? "order" : "orders"}
            {live.status === "Exhausted" ? "" : " so far"}
          </p>
          <LoadMore status={live.status} onMore={() => live.loadMore(PAGE)} />
        </div>
      ) : null}
    </div>
  );
}

function OrderRow({ row }: { row: Row }) {
  return (
    <tr className="relative border-b border-border hover:bg-surface">
      <td className="py-2.5 pr-4">
        <Link
          href={`${BASE}/${row._id}`}
          className="font-medium tabular-nums text-ink after:absolute after:inset-0 hover:text-primary"
        >
          #{row.number}
        </Link>
        <span className="block text-xs tabular-nums text-muted">
          {day(row.createdAt)}
        </span>
        <span className="block max-w-[50vw] truncate text-xs text-ink-secondary md:hidden">
          {row.customerName}
        </span>
      </td>
      <td className="hidden max-w-72 py-2.5 pr-4 md:table-cell">
        <span className="block truncate text-ink">{row.customerName}</span>
        {row.email && row.email !== row.customerName ? (
          <span className="block truncate text-xs text-muted">{row.email}</span>
        ) : null}
      </td>
      <td className="hidden whitespace-nowrap py-2.5 pr-4 text-right tabular-nums text-ink-secondary sm:table-cell">
        {row.units.toLocaleString()} {row.units === 1 ? "unit" : "units"}
        <span className="block text-xs text-muted">
          {row.lineCount.toLocaleString()}{" "}
          {row.lineCount === 1 ? "line" : "lines"}
        </span>
      </td>
      <td className="whitespace-nowrap py-2.5 pr-4 text-right font-medium tabular-nums text-ink">
        {money(row.total)}
        {row.currency !== "USD" ? (
          <span className="ml-1 text-xs text-muted">{row.currency}</span>
        ) : null}
      </td>
      <td className="py-2.5">
        <Badge tone={row.status.tone}>{row.status.label}</Badge>
      </td>
    </tr>
  );
}

function SkeletonRows() {
  return Array.from({ length: 10 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-3 pr-4">
        <div className="animate-pulse space-y-1.5">
          <div className="h-3.5 w-16 rounded-sm bg-surface-raised" />
          <div className="h-3 w-24 rounded-sm bg-surface" />
        </div>
      </td>
      <td className="hidden pr-4 md:table-cell">
        <div className="h-3.5 w-40 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="ml-auto h-3.5 w-14 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="pr-4">
        <div className="ml-auto h-3.5 w-16 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td>
        <div className="h-4 w-20 animate-pulse rounded-sm bg-surface" />
      </td>
    </tr>
  ));
}

function EmptyResult({
  search,
  filtered,
  onClear,
}: {
  search: string;
  filtered: boolean;
  onClear: () => void;
}) {
  const box =
    "rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm";
  if (search.trim() !== "") {
    return (
      <div className={box}>
        <p className="text-ink">No orders match “{search.trim()}”.</p>
        <p className="mt-1 text-ink-secondary">
          Search finds an order number, an email, or a customer name.
        </p>
        <button
          type="button"
          className={`${secondaryButton} mt-3`}
          onClick={onClear}
        >
          Clear search
        </button>
      </div>
    );
  }
  return (
    <div className={box}>
      <p className="text-ink">
        {filtered
          ? "No orders have this status."
          : "No WooCommerce orders yet."}
      </p>
      {filtered ? null : (
        <p className="mt-1 text-ink-secondary">
          Run a full sync above to read every order from WooCommerce.
        </p>
      )}
    </div>
  );
}
