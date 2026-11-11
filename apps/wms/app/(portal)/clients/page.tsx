"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { api } from "@ths/backend/api";
import { SearchBox } from "@/components/list-controls";
import { Pager, usePagedRows, useUrlDraft } from "@/components/paging";
import { Badge, PageHeader, money, secondaryButton } from "@/components/ui";
import { standing } from "@/lib/client-standing";

type Row = FunctionReturnType<typeof api.clients.directory>[number];

const BASE = "/clients";
const PAGE = 50;

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

function matches(row: Row, words: string[]): boolean {
  const text = [row.name, row.slug, row.place ?? "", ...row.companyNames]
    .join(" ")
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

export default function ClientsPage() {
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  const [search, setSearch] = useUrlDraft("q");
  const clients = useQuery(api.clients.directory, {});
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = clients?.filter((row) => matches(row, words));
  const list = usePagedRows(rows, { size: PAGE });
  const top = useRef<HTMLDivElement>(null);

  function onSearch(next: string) {
    setSearch(next);
    const trimmed = next.trim();
    window.history.replaceState(
      null,
      "",
      trimmed === "" ? BASE : `${BASE}?q=${encodeURIComponent(next)}`,
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Clients">
        Every business THS has sold to on the THS website, read from WooCommerce
        order history, and every client that runs its own storefront.
      </PageHeader>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p
          className="font-display text-sm tabular-nums text-muted"
          aria-live="polite"
        >
          {rows === undefined
            ? "Loading clients…"
            : words.length > 0
              ? `${rows.length.toLocaleString()} of ${clients!.length.toLocaleString()} clients`
              : `${rows.length.toLocaleString()} ${rows.length === 1 ? "client" : "clients"}`}
        </p>
        <SearchBox
          filter={{ search }}
          onChange={(change) => onSearch(change.search ?? "")}
          label="Client or company name"
        />
      </div>

      {rows === undefined || rows.length > 0 ? (
        <div ref={top} className="overflow-x-auto">
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">Clients</caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Client
                </th>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Standing
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 text-right font-medium md:table-cell"
                >
                  Users
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 text-right font-medium sm:table-cell"
                >
                  Orders
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 text-right font-medium sm:table-cell"
                >
                  Spent
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium lg:table-cell"
                >
                  Last order
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 text-right font-medium md:table-cell"
                >
                  Negotiated prices
                </th>
              </tr>
            </thead>
            <tbody>
              {list.rows === undefined ? (
                <SkeletonRows />
              ) : (
                list.rows.map((row) => <ClientRow key={row._id} row={row} />)
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm">
          {words.length > 0 ? (
            <>
              <p className="text-ink">No clients match “{query.trim()}”.</p>
              <p className="mt-1 text-ink-secondary">
                Search finds a client name, a company name from its orders, or a
                city.
              </p>
              <button
                type="button"
                className={`${secondaryButton} mt-3`}
                onClick={() => onSearch("")}
              >
                Clear search
              </button>
            </>
          ) : (
            <>
              <p className="text-ink">No clients yet.</p>
              <p className="mt-1 text-ink-secondary">
                A client appears when a WooCommerce order that names a company
                is synced.
              </p>
            </>
          )}
        </div>
      )}

      <Pager list={list} noun={["client", "clients"]} top={top} />
    </div>
  );
}

function ClientRow({ row }: { row: Row }) {
  const { label, tone } = standing(row);
  const others = row.companyNames.filter((name) => name !== row.name).length;
  return (
    <tr className="relative border-b border-border hover:bg-surface">
      <td className="max-w-[55vw] py-2.5 pr-4 sm:max-w-80">
        <Link
          href={`${BASE}/${row._id}`}
          className="block truncate font-medium text-ink after:absolute after:inset-0 hover:text-primary"
        >
          {row.name}
        </Link>
        <span className="block truncate text-xs text-muted">
          {[
            row.place,
            others > 0
              ? `${others} more company ${others === 1 ? "name" : "names"}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ") || row.slug}
        </span>
      </td>
      <td className="py-2.5 pr-4">
        <span className="flex flex-wrap gap-1">
          <Badge tone={tone}>{label}</Badge>
          {row.requests > 0 ? (
            <Badge tone="caution">
              {row.requests} {row.requests === 1 ? "request" : "requests"}
            </Badge>
          ) : null}
        </span>
      </td>
      <td className="hidden py-2.5 pr-4 text-right tabular-nums text-ink-secondary md:table-cell">
        {row.users.toLocaleString()}
      </td>
      <td className="hidden py-2.5 pr-4 text-right tabular-nums text-ink-secondary sm:table-cell">
        {row.orderCount.toLocaleString()}
      </td>
      <td className="hidden whitespace-nowrap py-2.5 pr-4 text-right font-medium tabular-nums text-ink sm:table-cell">
        {row.orderCount > 0 ? money(row.totalSpent) : "—"}
      </td>
      <td className="hidden whitespace-nowrap py-2.5 pr-4 tabular-nums text-ink-secondary lg:table-cell">
        {row.lastOrderAt ? day(row.lastOrderAt) : "—"}
      </td>
      <td className="hidden py-2.5 text-right tabular-nums text-ink-secondary md:table-cell">
        {row.negotiatedPrices > 0 ? row.negotiatedPrices.toLocaleString() : "—"}
      </td>
    </tr>
  );
}

function SkeletonRows() {
  return Array.from({ length: 10 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-3 pr-4">
        <div className="animate-pulse space-y-1.5">
          <div className="h-3.5 w-48 rounded-sm bg-surface-raised" />
          <div className="h-3 w-24 rounded-sm bg-surface" />
        </div>
      </td>
      <td className="pr-4">
        <div className="h-4 w-20 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="hidden pr-4 md:table-cell">
        <div className="ml-auto h-3.5 w-6 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="ml-auto h-3.5 w-6 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="ml-auto h-3.5 w-16 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden pr-4 lg:table-cell">
        <div className="h-3.5 w-20 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden md:table-cell">
        <div className="ml-auto h-3.5 w-6 animate-pulse rounded-sm bg-surface-raised" />
      </td>
    </tr>
  ));
}
