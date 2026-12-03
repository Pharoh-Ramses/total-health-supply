"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { api } from "@ths/backend/api";
import { SearchBox, Segmented } from "@/components/list-controls";
import { Pager, usePagedRows, useUrlDraft } from "@/components/paging";
import { RxBadges, useToday } from "@/components/rx-review";
import {
  Badge,
  PageHeader,
  Tabs,
  money,
  secondaryButton,
} from "@/components/ui";
import { standing } from "@/lib/client-standing";
import {
  RX_FILTERS,
  RX_FILTER_IDS,
  rxFilterOf,
  rxOrders,
  type RxFilter,
} from "@/lib/rx-approval";

type Row = FunctionReturnType<typeof api.clients.directory>[number];

const BASE = "/clients";
const PAGE = 50;

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

/**
 * A practice waiting on a membership decision, negotiated prices, a team join
 * request, or an Rx request. License needed has its own Rx filter, since that
 * list can be long.
 */
function needsAttention(row: Row): boolean {
  return (
    row.membership?.status === "pending" ||
    row.openPriceRequest ||
    row.requests > 0 ||
    row.rx.todo === "review_request"
  );
}

const SHOWS = {
  all: { label: "All clients", keep: () => true },
  attention: { label: "Needs attention", keep: needsAttention },
  pending: {
    label: "Pending",
    keep: (row: Row) => row.membership?.status === "pending",
  },
  approved: {
    label: "Approved",
    keep: (row: Row) => row.membership?.status === "approved",
  },
  declined: {
    label: "Declined",
    keep: (row: Row) => row.membership?.status === "declined",
  },
} satisfies Record<string, { label: string; keep: (row: Row) => boolean }>;

type Show = keyof typeof SHOWS;

function showOf(raw: string | null): Show {
  return raw === "attention" ||
    raw === "pending" ||
    raw === "approved" ||
    raw === "declined"
    ? raw
    : "all";
}

function hrefFor(show: Show, rx: RxFilter, q: string): string {
  const params = new URLSearchParams();
  if (show !== "all") params.set("show", show);
  if (rx !== "any") params.set("rx", rx);
  if (q.trim() !== "") params.set("q", q);
  const query = params.toString();
  return query === "" ? BASE : `${BASE}?${query}`;
}

function matches(row: Row, words: string[]): boolean {
  const text = [row.name, row.slug, row.place ?? "", ...row.companyNames]
    .join(" ")
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

export default function ClientsPage() {
  const params = useSearchParams();
  const show = showOf(params.get("show"));
  const rx = rxFilterOf(params.get("rx"));
  const query = params.get("q") ?? "";
  const [search, setSearch] = useUrlDraft("q");
  const today = useToday();
  const clients = useQuery(api.clients.directory, {});
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const keepRx = (id: RxFilter) => (row: Row) =>
    RX_FILTERS[id].keep(row.rx, today);
  const order = RX_FILTERS[rx].order;
  const filtered = clients?.filter(SHOWS[show].keep).filter(keepRx(rx));
  const shown = order
    ? filtered && [...filtered].sort((a, b) => order(a.rx, b.rx))
    : filtered;
  const rows = shown?.filter((row) => matches(row, words));
  const list = usePagedRows(rows, { size: PAGE });
  const top = useRef<HTMLDivElement>(null);

  function onSearch(next: string) {
    setSearch(next);
    window.history.replaceState(null, "", hrefFor(show, rx, next));
  }

  function onRx(next: RxFilter) {
    window.history.replaceState(null, "", hrefFor(show, next, search));
  }

  const scope = `${
    show === "all"
      ? "clients"
      : show === "attention"
        ? "clients that need attention"
        : `${SHOWS[show].label.toLowerCase()} clients`
  }${rx === "any" ? "" : ` under Rx approval “${RX_FILTERS[rx].label}”`}`;

  return (
    <div className="space-y-6">
      <PageHeader title="Clients">
        Practices that applied on the shop, historical buyers from WooCommerce
        order history, and clients that run their own storefront.
      </PageHeader>

      <Tabs
        label="Show"
        items={(Object.keys(SHOWS) as Show[]).map((id) => ({
          href: hrefFor(id, rx, query),
          label: SHOWS[id].label,
          active: id === show,
          count:
            clients?.filter(keepRx(rx)).filter(SHOWS[id].keep).length ?? null,
        }))}
      />

      <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <span className="shrink-0 font-display text-sm font-medium text-ink-secondary">
          Rx approval
        </span>
        <Segmented
          label="Rx approval"
          value={rx}
          options={RX_FILTER_IDS.map((id) => ({
            id,
            label: RX_FILTERS[id].label,
            count:
              clients?.filter(SHOWS[show].keep).filter(keepRx(id)).length ??
              null,
          }))}
          onChange={onRx}
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p
          className="font-display text-sm tabular-nums text-muted"
          aria-live="polite"
        >
          {rows === undefined
            ? "Loading clients…"
            : words.length > 0
              ? `${rows.length.toLocaleString()} of ${shown!.length.toLocaleString()} clients`
              : `${rows.length.toLocaleString()} ${rows.length === 1 ? "client" : "clients"}`}
          {rx === "license_needed" && rows?.length
            ? ", most recent Rx order first"
            : rx === "expiring" && rows?.length
              ? ", soonest expiry first"
              : null}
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
                  className="hidden py-2.5 pr-4 font-medium sm:table-cell"
                >
                  Rx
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
                list.rows.map((row) => (
                  <ClientRow key={row._id} row={row} today={today} />
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm">
          {words.length > 0 ? (
            <>
              <p className="text-ink">
                No {scope} match “{query.trim()}”.
              </p>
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
          ) : rx !== "any" ? (
            <>
              <p className="text-ink">No {scope}.</p>
              <button
                type="button"
                className={`${secondaryButton} mt-3`}
                onClick={() => onRx("any")}
              >
                Show any Rx approval
              </button>
            </>
          ) : show === "attention" ? (
            <p className="text-ink">
              No client is waiting on a membership decision, prices, a team join
              request, or an Rx request.
            </p>
          ) : show !== "all" ? (
            <p className="text-ink">
              No {SHOWS[show].label.toLowerCase()} clients.
            </p>
          ) : (
            <>
              <p className="text-ink">No clients yet.</p>
              <p className="mt-1 text-ink-secondary">
                A client appears when a practice applies on the shop or a
                WooCommerce order that names a company is synced.
              </p>
            </>
          )}
        </div>
      )}

      <Pager list={list} noun={["client", "clients"]} top={top} />
    </div>
  );
}

/** Rx badges, plus the Rx order count when the client needs a license. */
function RxCell({
  rx,
  today,
  className,
}: {
  rx: Row["rx"];
  today: string;
  className: string;
}) {
  return (
    <span className={className}>
      <span className="flex flex-wrap gap-1">
        <RxBadges rx={rx} today={today} />
      </span>
      {rx.todo === "add_license" && rx.history ? (
        <span className="mt-0.5 block text-xs tabular-nums text-muted">
          {rxOrders(rx.history, today)}
        </span>
      ) : null}
    </span>
  );
}

function ClientRow({ row, today }: { row: Row; today: string }) {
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
          {row.openPriceRequest ? (
            <Badge tone="info">Price request</Badge>
          ) : null}
          {row.requests > 0 ? (
            <Badge tone="caution">
              {row.requests} {row.requests === 1 ? "request" : "requests"}
            </Badge>
          ) : null}
        </span>
        <RxCell rx={row.rx} today={today} className="mt-1 block sm:hidden" />
      </td>
      <td className="hidden py-2.5 pr-4 sm:table-cell">
        <RxCell rx={row.rx} today={today} className="block" />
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
      <td className="hidden pr-4 sm:table-cell">
        <div className="h-4 w-16 animate-pulse rounded-sm bg-surface" />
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
