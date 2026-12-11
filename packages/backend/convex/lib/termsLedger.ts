import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { isPastDue } from "./terms";

export type OpenTermsOrder = {
  storefrontOrderId: Id<"storefrontOrders">;
  fulfillmentOrderId: Id<"fulfillmentOrders">;
  orderNumber: string;
  total: number;
  createdAt: number;
  dueDay: string | null;
  pastDue: boolean;
};

export type PaidTermsOrder = {
  storefrontOrderId: Id<"storefrontOrders">;
  fulfillmentOrderId: Id<"fulfillmentOrders">;
  orderNumber: string;
  total: number;
  dueDay: string | null;
  paidAt: number | null;
};

export type ClientTermsLedger = {
  unpaidCents: number;
  pastDueCount: number;
  openOrderCount: number;
  openOrders: OpenTermsOrder[];
};

export type ClientTermsActivity = ClientTermsLedger & {
  recentPaid: PaidTermsOrder[];
};

/**
 * Unpaid, non-cancelled Net 30 balance and recent paid Net 30 invoices for one client.
 * Paid and cancelled fulfillment orders immediately release credit back to the limit.
 */
export async function clientTermsActivity(
  ctx: QueryCtx | MutationCtx,
  clientId: Id<"clients">,
  today: string,
  recentPaidLimit = 5,
): Promise<ClientTermsActivity> {
  const orders = await ctx.db
    .query("storefrontOrders")
    .withIndex("by_client_created", (q) => q.eq("clientId", clientId))
    .order("desc")
    .collect();

  let unpaidCents = 0;
  let pastDueCount = 0;
  const openOrders: OpenTermsOrder[] = [];
  const recentPaid: PaidTermsOrder[] = [];

  for (const order of orders) {
    const isTerms =
      order.source === "terms" || order.eligibility?.method === "terms";
    if (!isTerms || !order.fulfillmentOrderId) continue;
    const fulfillment = await ctx.db.get(order.fulfillmentOrderId);
    if (!fulfillment || fulfillment.status === "cancelled") continue;

    const dueDay = fulfillment.paymentTerms?.dueDay ?? null;
    if (fulfillment.paymentStatus === "paid") {
      if (recentPaid.length < recentPaidLimit) {
        recentPaid.push({
          storefrontOrderId: order._id,
          fulfillmentOrderId: fulfillment._id,
          orderNumber: order.orderNumber,
          total: order.total,
          dueDay,
          paidAt: fulfillment.paidAt ?? null,
        });
      }
      continue;
    }

    const cents = Math.max(0, Math.round(order.total * 100));
    const pastDue = dueDay !== null && isPastDue(dueDay, today);
    unpaidCents += cents;
    if (pastDue) pastDueCount += 1;
    openOrders.push({
      storefrontOrderId: order._id,
      fulfillmentOrderId: fulfillment._id,
      orderNumber: order.orderNumber,
      total: order.total,
      createdAt: order.createdAt,
      dueDay,
      pastDue,
    });
  }

  return {
    unpaidCents,
    pastDueCount,
    openOrderCount: openOrders.length,
    openOrders,
    recentPaid,
  };
}

export async function clientTermsLedger(
  ctx: QueryCtx | MutationCtx,
  clientId: Id<"clients">,
  today: string,
): Promise<ClientTermsLedger> {
  const { unpaidCents, pastDueCount, openOrderCount, openOrders } =
    await clientTermsActivity(ctx, clientId, today, 0);
  return { unpaidCents, pastDueCount, openOrderCount, openOrders };
}
