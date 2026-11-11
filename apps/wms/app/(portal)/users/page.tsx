"use client";

import { useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@ths/backend/api";
import { SearchBox } from "@/components/list-controls";
import { Pager, useUrlDraft, type PagedList } from "@/components/paging";
import { Badge, PageHeader, money, secondaryButton } from "@/components/ui";
import { pageAt } from "@/lib/page-number";

type Directory = FunctionReturnType<typeof api.users.directory>;
type Row = Directory["rows"][number];
type Show = FunctionArgs<typeof api.users.directory>["show"];

const BASE = "/users";
const PAGE = 50;

const SHOWS: ReadonlyArray<{
  id: Show;
  label: string;
  count: keyof Directory["counts"];
  empty: string;
}> = [
  {
    id: "all",
    label: "All",
    count: "all",
    empty: "No one has a THS customer record yet.",
  },
  {
    id: "signed_in",
    label: "Signed in",
    count: "signedIn",
    empty: "No one has signed in to the new shop yet.",
  },
  {
    id: "buyers",
    label: "Buyers",
    count: "buyers",
    empty: "No one has bought yet.",
  },
  {
    id: "never_ordered",
    label: "Never ordered",
    count: "neverOrdered",
    empty: "Everyone here has bought.",
  },
];

function showOf(raw: string | null): Show {
  return SHOWS.find((entry) => entry.id === raw)?.id ?? "all";
}

function hrefFor(show: Show, q: string): string {
  const params = new URLSearchParams();
  if (show !== "all") params.set("show", show);
  if (q.trim() !== "") params.set("q", q);
  const query = params.toString();
  return query === "" ? BASE : `${BASE}?${query}`;
}

/** The last answer for the same filter and search stays on screen while the next page loads. */
function useHeld(data: Directory | undefined, scope: string) {
  const [held, setHeld] = useState<{ scope: string; data: Directory } | null>(
    null,
  );
  if (data !== undefined && (held?.data !== data || held.scope !== scope))
    setHeld({ scope, data });
  return data ?? (held?.scope === scope ? held.data : undefined);
}

export default function UsersPage() {
  const params = useSearchParams();
  const pathname = usePathname();
  const show = showOf(params.get("show"));
  const query = params.get("q") ?? "";
  const asked = Number(params.get("page") ?? "1");
  const [search, setSearch] = useUrlDraft("q");
  const top = useRef<HTMLDivElement>(null);

  const scope = JSON.stringify([show, query.trim()]);
  const data = useHeld(
    useQuery(api.users.directory, {
      show,
      q: query,
      page: Number.isFinite(asked) ? asked : 1,
    }),
    scope,
  );
  const spot = pageAt({
    pathname,
    params,
    key: "page",
    size: PAGE,
    total: data?.total,
  });
  const list: PagedList<Row> =
    data === undefined
      ? { ...spot, status: "loading", rows: undefined, more: false }
      : { ...spot, status: "ready", rows: data.rows };

  function onSearch(next: string) {
    setSearch(next);
    window.history.replaceState(null, "", hrefFor(show, next));
  }

  const searching = query.trim() !== "";
  const current = SHOWS.find((entry) => entry.id === show)!;

  return (
    <div className="space-y-6">
      <PageHeader title="Users">
        Everyone with a customer record on the THS shop: WooCommerce accounts,
        people who signed in to the new shop, and everyone who bought.
      </PageHeader>

      <div
        role="group"
        aria-label="Show"
        className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-1 font-display sm:grid-cols-4"
      >
        {SHOWS.map((entry) => {
          const active = entry.id === show;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={active}
              onClick={() =>
                window.history.pushState(null, "", hrefFor(entry.id, query))
              }
              className={[
                "rounded-md px-4 py-3 text-left",
                active
                  ? "bg-bg shadow-[0_1px_2px_oklch(0.22_0.025_230/0.08)]"
                  : "hover:bg-surface-raised",
              ].join(" ")}
            >
              <span className="block text-2xl font-semibold tabular-nums text-ink">
                {data ? (
                  data.counts[entry.count].toLocaleString()
                ) : (
                  <span className="inline-block h-7 w-14 animate-pulse rounded-sm bg-surface-raised align-middle" />
                )}
              </span>
              <span
                className={`block text-sm ${active ? "font-medium text-ink" : "text-ink-secondary"}`}
              >
                {entry.label}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p
          className="font-display text-sm tabular-nums text-muted"
          aria-live="polite"
        >
          {data === undefined
            ? "Loading people…"
            : searching
              ? `${data.total.toLocaleString()} ${data.total === 1 ? "match" : "matches"}`
              : `${data.total.toLocaleString()} ${data.total === 1 ? "person" : "people"}`}
        </p>
        <SearchBox
          filter={{ search }}
          onChange={(change) => onSearch(change.search ?? "")}
          label="Name, email, company, or client"
        />
      </div>

      {data === undefined || data.rows.length > 0 ? (
        <div ref={top} className="overflow-x-auto">
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">Users</caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Person
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium md:table-cell"
                >
                  Clients
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium sm:table-cell"
                >
                  Shop
                </th>
                <th
                  scope="col"
                  className="py-2.5 pr-4 text-right font-medium"
                >
                  Orders
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 text-right font-medium sm:table-cell"
                >
                  Spent
                </th>
              </tr>
            </thead>
            <tbody>
              {data === undefined ? (
                <SkeletonRows />
              ) : (
                data.rows.map((row) => <UserRow key={row._id} row={row} />)
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm">
          {searching ? (
            <>
              <p className="text-ink">No people match “{query.trim()}”.</p>
              <p className="mt-1 text-ink-secondary">
                Search finds a name, an email, a billing company, or a client
                name.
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
              <p className="text-ink">{current.empty}</p>
              {show === "all" ? (
                <p className="mt-1 text-ink-secondary">
                  People appear when WooCommerce customers sync or someone
                  signs in to the shop.
                </p>
              ) : null}
            </>
          )}
        </div>
      )}

      <Pager list={list} noun={["person", "people"]} top={top} />
    </div>
  );
}

function UserRow({ row }: { row: Row }) {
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
          {[row.name === row.email ? null : row.email, row.company]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </td>
      <td className="hidden max-w-72 py-2.5 pr-4 md:table-cell">
        {row.clients.length > 0 ? (
          <span className="flex flex-wrap gap-1">
            {row.clients.map((client) => (
              <Badge key={client._id} tone="neutral">
                {client.name}
              </Badge>
            ))}
          </span>
        ) : (
          <span className="text-muted">—</span>
        )}
      </td>
      <td className="hidden py-2.5 pr-4 sm:table-cell">
        {row.signedIn ? <Badge tone="info">Signed in</Badge> : null}
      </td>
      <td className="py-2.5 pr-4 text-right tabular-nums text-ink-secondary">
        {row.ordersCount > 0 ? row.ordersCount.toLocaleString() : "—"}
      </td>
      <td className="hidden whitespace-nowrap py-2.5 text-right font-medium tabular-nums text-ink sm:table-cell">
        {row.ordersCount > 0 ? money(row.totalSpent) : "—"}
      </td>
    </tr>
  );
}

function SkeletonRows() {
  return Array.from({ length: 10 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-3 pr-4">
        <div className="animate-pulse space-y-1.5">
          <div className="h-3.5 w-40 rounded-sm bg-surface-raised" />
          <div className="h-3 w-56 rounded-sm bg-surface" />
        </div>
      </td>
      <td className="hidden pr-4 md:table-cell">
        <div className="h-4 w-24 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="h-4 w-16 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="pr-4">
        <div className="ml-auto h-3.5 w-6 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden sm:table-cell">
        <div className="ml-auto h-3.5 w-16 animate-pulse rounded-sm bg-surface-raised" />
      </td>
    </tr>
  ));
}
