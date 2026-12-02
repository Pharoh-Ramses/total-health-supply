import { KNOWN_ORDER_STATUSES } from "@ths/backend/order-status";

import { formatOrderStatus } from "./format";

/** Statuses a shopper can filter by. Drafts and deleted imports never matter to them. */
export const ORDER_HISTORY_STATUSES = KNOWN_ORDER_STATUSES.filter(
  (status) => status !== "checkout-draft" && status !== "trash",
).map((value) => ({ value, label: formatOrderStatus(value) }));

const MAX_SEARCH_LENGTH = 100;

export type OrderHistoryValues = {
  q: string;
  status: string;
  from: string;
  to: string;
};

export type OrderHistoryQuery = {
  values: OrderHistoryValues;
  cursor: string | null;
  active: boolean;
  /** Arguments for `api.account.orders`; dates are whole days in the server's time zone. */
  filter: { search?: string; status?: string; from?: number; to?: number };
};

type RawParams = Record<string, string | string[] | undefined>;

function first(raw: RawParams, key: string) {
  const value = raw[key];
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** Milliseconds at local midnight of a YYYY-MM-DD day, or null for anything else. */
function dayStart(day: string, offset = 0): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const [year, month, date] = match.slice(1).map(Number);
  const value = new Date(year, month - 1, date);
  if (value.getFullYear() !== year || value.getMonth() !== month - 1 || value.getDate() !== date) {
    return null;
  }
  value.setDate(value.getDate() + offset);
  return value.getTime();
}

export function readOrderHistoryParams(raw: RawParams): OrderHistoryQuery {
  const q = first(raw, "q").slice(0, MAX_SEARCH_LENGTH);
  const statusParam = first(raw, "status");
  const status = ORDER_HISTORY_STATUSES.some((option) => option.value === statusParam)
    ? statusParam
    : "";
  let from = dayStart(first(raw, "from")) === null ? "" : first(raw, "from");
  let to = dayStart(first(raw, "to")) === null ? "" : first(raw, "to");
  if (from && to && from > to) [from, to] = [to, from];
  const filter: OrderHistoryQuery["filter"] = {};
  if (q) filter.search = q;
  if (status) filter.status = status;
  if (from) filter.from = dayStart(from)!;
  if (to) filter.to = dayStart(to, 1)! - 1;
  return {
    values: { q, status, from, to },
    cursor: first(raw, "cursor") || null,
    active: Boolean(q || status || from || to),
    filter,
  };
}

export function orderHistoryHref(values: OrderHistoryValues, cursor?: string) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
  if (cursor) params.set("cursor", cursor);
  const query = params.toString();
  return query ? `/account/orders?${query}` : "/account/orders";
}
