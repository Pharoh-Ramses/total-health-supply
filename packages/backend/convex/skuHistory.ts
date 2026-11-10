import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";

import { staffQuery } from "./lib/access";
import { countsAsSale, describeOrderStatus } from "./lib/orderStatus";
import { mainLevel, mainLocationId } from "./lib/stock";
import { customerName, orderSource } from "./wooOrders";

const DAY_MS = 86_400_000;
const MONTHS = 24;
const SALES_LINE_LIMIT = 8_000;
const TIMELINE_MOVEMENT_LIMIT = 500;

function cents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function monthKey(at: number): string {
  return new Date(at).toISOString().slice(0, 7);
}

/**
 * What a SKU sold across every storefront order, counting only statuses that
 * are sales. Months are UTC calendar months, oldest first, the current month
 * last, with zero months included.
 */
export const sales = staffQuery({
  args: { skuId: v.id("skus") },
  handler: async (ctx, args) => {
    const lines = await ctx.db
      .query("storefrontOrderLines")
      .withIndex("by_sku_ordered", (q) => q.eq("skuId", args.skuId))
      .take(SALES_LINE_LIMIT);
    const sold = lines.filter((line) => countsAsSale(line.status));
    const now = Date.now();
    const unitsSince = (days: number) =>
      sold.filter((line) => line.orderedAt >= now - days * DAY_MS).reduce((sum, line) => sum + line.quantity, 0);

    const current = new Date(now);
    const months = Array.from({ length: MONTHS }, (_, index) => {
      const start = Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - (MONTHS - 1 - index), 1);
      return { month: monthKey(start), units: 0, revenue: 0, orderIds: new Set<string>() };
    });
    const byMonth = new Map(months.map((bucket) => [bucket.month, bucket]));
    for (const line of sold) {
      const bucket = byMonth.get(monthKey(line.orderedAt));
      if (!bucket) continue;
      bucket.units += line.quantity;
      bucket.revenue += line.lineTotal;
      bucket.orderIds.add(line.orderId);
    }

    return {
      lifetime: {
        units: sold.reduce((sum, line) => sum + line.quantity, 0),
        revenue: cents(sold.reduce((sum, line) => sum + line.lineTotal, 0)),
        orders: new Set(sold.map((line) => line.orderId)).size,
        firstSoldAt: sold[0]?.orderedAt ?? null,
        lastSoldAt: sold.at(-1)?.orderedAt ?? null,
      },
      recent: { days30: unitsSince(30), days90: unitsSince(90), days365: unitsSince(365) },
      monthly: months.map((bucket) => ({
        month: bucket.month,
        units: bucket.units,
        revenue: cents(bucket.revenue),
        orders: bucket.orderIds.size,
      })),
      truncated: lines.length === SALES_LINE_LIMIT,
    };
  },
});

/** Every storefront order line that carried this SKU, newest first, with its order. Any status. */
export const ordersPage = staffQuery({
  args: { skuId: v.id("skus"), paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("storefrontOrderLines")
      .withIndex("by_sku_ordered", (q) => q.eq("skuId", args.skuId))
      .order("desc")
      .paginate(args.paginationOpts);
    const page = await Promise.all(
      result.page.map(async (line) => {
        const order = await ctx.db.get(line.orderId);
        return {
          lineId: line._id,
          orderId: line.orderId,
          orderNumber: order?.orderNumber ?? "unknown",
          source: order ? orderSource(order) : "unknown",
          status: describeOrderStatus(line.status),
          orderedAt: line.orderedAt,
          customerName: order ? customerName(order) : "",
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
        };
      }),
    );
    return { ...result, page };
  },
});

/**
 * Actual on-hand at the MAIN location over time, rebuilt backwards from the
 * current level through each movement's signed change. It stops at the first
 * movement recorded before changes were signed, because that row cannot say
 * how on-hand moved.
 */
export const stockTimeline = staffQuery({
  args: { skuId: v.id("skus") },
  handler: async (ctx, args) => {
    const [level, locationId] = await Promise.all([mainLevel(ctx, args.skuId), mainLocationId(ctx)]);
    const movements = await ctx.db
      .query("inventoryMovements")
      .withIndex("by_sku", (q) => q.eq("skuId", args.skuId))
      .order("desc")
      .take(TIMELINE_MOVEMENT_LIMIT + 1);
    const points: Array<{
      movementId: (typeof movements)[number]["_id"];
      at: number;
      type: (typeof movements)[number]["type"];
      delta: number;
      onHandBefore: number;
      onHandAfter: number;
      note: string | null;
    }> = [];
    let onHand = level.onHand;
    let end: "start_of_history" | "unsigned_movement" | "limit" = "start_of_history";
    for (const [index, movement] of movements.entries()) {
      if (index === TIMELINE_MOVEMENT_LIMIT) {
        end = "limit";
        break;
      }
      if (movement.locationId !== locationId) continue;
      if (movement.delta === undefined) {
        end = "unsigned_movement";
        break;
      }
      points.push({
        movementId: movement._id,
        at: movement._creationTime,
        type: movement.type,
        delta: movement.delta,
        onHandBefore: onHand - movement.delta,
        onHandAfter: onHand,
        note: movement.note ?? null,
      });
      onHand -= movement.delta;
    }
    return { onHand: level.onHand, points, end };
  },
});
