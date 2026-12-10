"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { api } from "@ths/backend/api";
import { SearchBox, Segmented } from "@/components/list-controls";
import { Pager, usePagedRows, useUrlDraft } from "@/components/paging";
import { formatPhone } from "@/components/membership-dialogs";
import { RxBadges, useToday } from "@/components/rx-review";
import {
  Badge,
  PageHeader,
  Tabs,
  inputClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import {
  SHOWS,
  clientHref,
  clientsHref,
  showOf,
  type ClientRow as Row,
  type Show,
} from "@/lib/client-list";
import { standing } from "@/lib/client-standing";
import {
  RX_FILTERS,
  RX_FILTER_IDS,
  rxFilterOf,
  rxOrders,
  type MembershipStatus,
  type RxFilter,
} from "@/lib/rx-approval";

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
  const show = showOf(params.get("show"));
  const rx = rxFilterOf(params.get("rx"));
  const query = params.get("q") ?? "";
  const [search, setSearch] = useUrlDraft("q");
  const today = useToday();
  const clients = useQuery(api.clients.directory, {});
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const keepRx = (id: RxFilter) => (row: Row) =>
    RX_FILTERS[id].keep(row.rx, today, row.membership?.status ?? null);
  const order = RX_FILTERS[rx].order;
  const filtered = clients?.filter(SHOWS[show].keep).filter(keepRx(rx));
  const shown = order
    ? filtered && [...filtered].sort((a, b) => order.compare(a.rx, b.rx))
    : filtered;
  const rows = shown?.filter((row) => matches(row, words));
  const list = usePagedRows(rows, { size: PAGE });
  const top = useRef<HTMLDivElement>(null);

  const listHref = clientsHref(show, rx, query);
  const rxCounts = RX_FILTER_IDS.map((id) => ({
    id,
    label: RX_FILTERS[id].label,
    count:
      clients?.filter(SHOWS[show].keep).filter(keepRx(id)).length ?? null,
  }));

  function onSearch(next: string) {
    setSearch(next);
    window.history.replaceState(null, "", clientsHref(show, rx, next));
  }

  function onRx(next: RxFilter) {
    window.history.replaceState(null, "", clientsHref(show, next, search));
  }

  const hint = RX_FILTERS[rx].hint;
  const scope = `${SHOWS[show].scope}${rx === "any" ? "" : ` under Rx approval “${RX_FILTERS[rx].label}”`}`;

  return (
    <div className="space-y-6">
      <PageHeader title="Clients">
        Practices that applied on the shop, historical buyers from WooCommerce
        order history, and clients that run their own storefront.
      </PageHeader>

      <Tabs
        label="Show"
        items={(Object.keys(SHOWS) as Show[]).map((id) => ({
          href: clientsHref(id, rx, query),
          label: SHOWS[id].label,
          active: id === show,
          count:
            clients?.filter(keepRx(rx)).filter(SHOWS[id].keep).length ?? null,
        }))}
      />

      <div className="grid gap-x-3 gap-y-1.5 font-display text-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
        <label className="block sm:hidden">
          <span className="mb-1 block font-medium text-ink-secondary">
            Rx approval
          </span>
          <select
            value={rx}
            onChange={(event) => onRx(rxFilterOf(event.target.value))}
            aria-describedby={hint ? "rx-filter-hint" : undefined}
            className={inputClass}
          >
            {rxCounts.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
                {option.count === null ? "" : ` (${option.count})`}
              </option>
            ))}
          </select>
        </label>
        <span className="hidden font-medium text-ink-secondary sm:block">
          Rx approval
        </span>
        <div className="hidden min-w-0 sm:block">
          <Segmented
            label="Rx approval"
            value={rx}
            options={rxCounts}
            onChange={onRx}
          />
        </div>
        {hint ? (
          <p id="rx-filter-hint" className="text-xs text-muted sm:col-start-2">
            {hint}
          </p>
        ) : null}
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
          {order && rows?.length ? `, ${order.caption}` : null}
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
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium sm:table-cell"
                >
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
                  <ClientRow
                    key={row._id}
                    row={row}
                    href={clientHref(row._id, listHref, rx)}
                    today={today}
                  />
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
              <p className="text-ink">
                No {SHOWS[show].scope} match this Rx filter.
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  className={primaryButton}
                  onClick={() => onRx("any")}
                >
                  Clear Rx filter
                </button>
                {show !== "all" ? (
                  <Link href={clientsHref("all", "any", "")} className={secondaryButton}>
                    Show all clients
                  </Link>
                ) : null}
              </div>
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

/** Rx badges, plus the Rx order count and a number to call when the client needs a license. */
function RxCell({
  rx,
  membershipStatus,
  phone,
  today,
}: {
  rx: Row["rx"];
  membershipStatus: MembershipStatus;
  phone: string | null;
  today: string;
}) {
  return (
    <>
      <span className="flex flex-wrap gap-1">
        <RxBadges rx={rx} today={today} membershipStatus={membershipStatus} />
      </span>
      {rx.todo === "add_license" && rx.history ? (
        <span className="mt-0.5 block text-xs tabular-nums text-muted">
          {rxOrders(rx.history, today)}
          {phone ? (
            <span className="block whitespace-nowrap">{formatPhone(phone)}</span>
          ) : null}
        </span>
      ) : null}
    </>
  );
}

function StandingBadges({ row }: { row: Row }) {
  const { label, tone } = standing(row);
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={tone}>{label}</Badge>
      {row.openPriceRequest ? <Badge tone="info">Price request</Badge> : null}
      {row.requests > 0 ? (
        <Badge tone="caution">
          {row.requests} {row.requests === 1 ? "request" : "requests"}
        </Badge>
      ) : null}
    </span>
  );
}

/** Below `sm` the row is one cell: name and place, then standing and Rx badges, then the Rx order line. */
function ClientRow({
  row,
  href,
  today,
}: {
  row: Row;
  href: string;
  today: string;
}) {
  const others = row.companyNames.filter((name) => name !== row.name).length;
  return (
    <tr className="relative border-b border-border hover:bg-surface">
      <td className="py-2.5 sm:max-w-80 sm:pr-4">
        <Link
          href={href}
          className="block font-medium text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 hover:text-primary sm:truncate"
        >
          {row.name}
        </Link>
        <span className="block text-xs text-muted [overflow-wrap:anywhere] sm:truncate">
          {[
            row.place,
            others > 0
              ? `${others} more company ${others === 1 ? "name" : "names"}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ") || row.slug}
        </span>
        <span className="mt-1.5 block space-y-1 sm:hidden">
          <StandingBadges row={row} />
          <RxCell
            rx={row.rx}
            membershipStatus={row.membership?.status ?? null}
            phone={row.phone}
            today={today}
          />
        </span>
      </td>
      <td className="hidden py-2.5 pr-4 sm:table-cell">
        <StandingBadges row={row} />
      </td>
      <td className="hidden py-2.5 pr-4 sm:table-cell">
        <RxCell
          rx={row.rx}
          membershipStatus={row.membership?.status ?? null}
          phone={row.phone}
          today={today}
        />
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
      <td className="hidden pr-4 sm:table-cell">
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
