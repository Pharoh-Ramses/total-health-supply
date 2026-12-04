import type { api } from "@ths/backend/api";
import type { FunctionReturnType } from "convex/server";

import { RX_FILTERS, rxFilterOf, type RxFilter } from "@/lib/rx-approval";

export type ClientRow = FunctionReturnType<
  typeof api.clients.directory
>[number];

const BASE = "/clients";

/**
 * A practice waiting on a membership decision, negotiated prices, a team join
 * request, or an Rx request. License needed has its own Rx filter, since that
 * list can be long.
 */
function needsAttention(row: ClientRow): boolean {
  return (
    row.membership?.status === "pending" ||
    row.openPriceRequest ||
    row.requests > 0 ||
    row.rx.todo === "review_request"
  );
}

/** The clients list's tabs. `scope` names the clients a tab shows, for result and empty-state lines. */
export const SHOWS = {
  all: { label: "All clients", scope: "clients", keep: () => true },
  attention: {
    label: "Needs attention",
    scope: "clients that need attention",
    keep: needsAttention,
  },
  pending: {
    label: "Pending",
    scope: "pending clients",
    keep: (row: ClientRow) => row.membership?.status === "pending",
  },
  approved: {
    label: "Approved",
    scope: "approved clients",
    keep: (row: ClientRow) => row.membership?.status === "approved",
  },
  declined: {
    label: "Declined",
    scope: "declined clients",
    keep: (row: ClientRow) => row.membership?.status === "declined",
  },
} satisfies Record<
  string,
  { label: string; scope: string; keep: (row: ClientRow) => boolean }
>;

export type Show = keyof typeof SHOWS;

export function showOf(raw: string | null): Show {
  return raw === "attention" ||
    raw === "pending" ||
    raw === "approved" ||
    raw === "declined"
    ? raw
    : "all";
}

/** The clients list URL for a tab, an Rx filter, and a search. */
export function clientsHref(show: Show, rx: RxFilter, q: string): string {
  const params = new URLSearchParams();
  if (show !== "all") params.set("show", show);
  if (rx !== "any") params.set("rx", rx);
  if (q.trim() !== "") params.set("q", q);
  const query = params.toString();
  return query === "" ? BASE : `${BASE}?${query}`;
}

/**
 * A client row's link. It carries the list it came from, so the detail page
 * can lead back to it, and opens at the Rx panel while an Rx filter is on.
 */
export function clientHref(id: string, from: string, rx: RxFilter): string {
  const back = from === BASE ? "" : `?from=${encodeURIComponent(from)}`;
  return `${BASE}/${id}${back}${rx === "any" ? "" : "#rx-approval"}`;
}

/**
 * Where the client page's back link goes and what it says, from its `from`
 * parameter. The link is rebuilt from the parsed list, so a crafted `from`
 * never leaves the clients list or the approvals page.
 */
export function backTo(from: string | null): { href: string; label: string } {
  if (from === "/requests" || from?.startsWith("/requests?")) {
    const params = new URLSearchParams(from.split("?")[1] ?? "");
    const kept = new URLSearchParams();
    for (const key of ["show", "type"]) {
      const value = params.get(key);
      if (value && /^[a-z_]+$/.test(value)) kept.set(key, value);
    }
    const query = kept.toString();
    return {
      href: query === "" ? "/requests" : `/requests?${query}`,
      label: "Back to Approvals & Pricing",
    };
  }
  if (!from?.startsWith(`${BASE}?`)) return { href: BASE, label: "Clients" };
  const params = new URLSearchParams(from.slice(BASE.length + 1));
  const show = showOf(params.get("show"));
  const rx = rxFilterOf(params.get("rx"));
  const q = params.get("q") ?? "";
  return {
    href: clientsHref(show, rx, q),
    label:
      rx !== "any"
        ? `Back to ${RX_FILTERS[rx].label}`
        : show !== "all"
          ? `Back to ${SHOWS[show].label}`
          : q.trim() !== ""
            ? "Back to search results"
            : "Clients",
  };
}
