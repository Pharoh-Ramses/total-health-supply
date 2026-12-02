import type { PaginationOptions, PaginationResult } from "convex/server";
import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/** `from` and `to` are inclusive bounds on `createdAt`, in milliseconds. */
export const orderHistoryFilterV = v.object({
  search: v.optional(v.string()),
  status: v.optional(v.string()),
  from: v.optional(v.number()),
  to: v.optional(v.number()),
});
export type OrderHistoryFilter = Infer<typeof orderHistoryFilterV>;

/** Whose orders a shopper may list: their own, plus their current practice's. */
export type OrderHistoryOwner = {
  customerId: Id<"storefrontCustomers">;
  clientId: Id<"clients"> | null;
};

type Order = Doc<"storefrontOrders">;
type Position = { createdAt: number; creationTime: number };

/**
 * Orders examined per call. A sparse search stops here and returns a short
 * page with a cursor, so one request never reads a whole practice's history.
 */
export const ORDER_HISTORY_SCAN_LIMIT = 400;
const MAX_PAGE_SIZE = 100;
const MAX_SEARCH_LENGTH = 100;
const LATEST = Number.MAX_SAFE_INTEGER;

function encode(position: Position) {
  return `${position.createdAt}_${position.creationTime}`;
}

/** An unreadable cursor starts from the newest order rather than failing. */
function decode(cursor: string | null): Position | null {
  if (!cursor) return null;
  const [createdAt, creationTime, extra] = cursor.split("_").map(Number);
  if (extra !== undefined || !Number.isFinite(createdAt) || !Number.isFinite(creationTime)) return null;
  return { createdAt, creationTime };
}

function positionOf(order: Order): Position {
  return { createdAt: order.createdAt, creationTime: order._creationTime };
}

/** Newest first: by `createdAt`, then by insertion, as both indexes order rows. */
function newer(a: Position, b: Position) {
  return a.createdAt > b.createdAt || (a.createdAt === b.createdAt && a.creationTime > b.creationTime);
}

function matcher(filter: OrderHistoryFilter) {
  const term = filter.search?.trim().toLowerCase().slice(0, MAX_SEARCH_LENGTH) ?? "";
  const status = filter.status?.trim() ?? "";
  return (order: Order) =>
    (status === "" || order.status === status) &&
    (term === "" ||
      order.orderNumber.toLowerCase().includes(term) ||
      order.lineItems.some(
        (line) => line.sku.toLowerCase().includes(term) || line.title.toLowerCase().includes(term),
      ));
}

/**
 * One page of the orders a shopper placed themselves plus their practice's
 * orders, newest first and each order once. Both sources are read in
 * `createdAt` order and merged, so pages never skip or repeat an order.
 */
export async function orderHistoryPage(
  ctx: QueryCtx,
  owner: OrderHistoryOwner,
  options: Pick<PaginationOptions, "numItems" | "cursor">,
  filter: OrderHistoryFilter = {},
): Promise<PaginationResult<Order>> {
  const size = Math.max(1, Math.min(MAX_PAGE_SIZE, Math.floor(options.numItems) || 1));
  const after = decode(options.cursor);
  const from = filter.from ?? 0;
  const to = Math.min(filter.to ?? LATEST, after?.createdAt ?? LATEST);
  const sources = [
    ctx.db
      .query("storefrontOrders")
      .withIndex("by_customer_created", (q) =>
        q.eq("customerId", owner.customerId).gte("createdAt", from).lte("createdAt", to),
      ),
    ...(owner.clientId
      ? [
          ctx.db
            .query("storefrontOrders")
            .withIndex("by_client_created", (q) =>
              q.eq("clientId", owner.clientId!).gte("createdAt", from).lte("createdAt", to),
            ),
        ]
      : []),
  ].map((query) => query.order("desc")[Symbol.asyncIterator]());

  // Rows at the cursor's own timestamp may already have been returned.
  const pull = async (source: AsyncIterator<Order>) => {
    for (;;) {
      const next = await source.next();
      if (next.done) return null;
      if (!after || newer(after, positionOf(next.value))) return next.value;
    }
  };

  const matches = matcher(filter);
  const page: Order[] = [];
  let heads = await Promise.all(sources.map(pull));
  let last = after;
  let scanned = 0;
  let isDone = false;
  for (;;) {
    let row: Order | null = null;
    for (const head of heads) {
      if (head && (!row || newer(positionOf(head), positionOf(row)))) row = head;
    }
    if (!row) {
      isDone = true;
      break;
    }
    if (matches(row)) {
      // One more match exists, so the caller can safely ask for another page.
      if (page.length === size) break;
      page.push(row);
    }
    last = positionOf(row);
    scanned += 1;
    const current = row;
    heads = await Promise.all(
      heads.map((head, index) => (head?._id === current._id ? pull(sources[index]) : head)),
    );
    if (scanned >= ORDER_HISTORY_SCAN_LIMIT && heads.some(Boolean)) break;
  }
  return { page, isDone, continueCursor: last ? encode(last) : "" };
}
