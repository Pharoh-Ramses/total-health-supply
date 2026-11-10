import { v } from "convex/values";

import { internalMutation } from "./_generated/server";
import { linesFromItems, writeOrderLines } from "./lib/orderLines";
import { loadOrderFacts } from "./lib/orderFlow";
import { markInitialized, moveCounted } from "./lib/queues";

const phaseV = v.union(
  v.literal("orders"),
  v.literal("tasks"),
  v.literal("checkouts"),
);
const PAGE = 100;

/**
 * Counts rows written before queue counting existed. Dry run by default: it
 * reports what it would set and writes nothing. It never sends to ShipStation
 * or QuickBooks and never changes stock. Run phases orders, tasks, checkouts
 * to completion, then `finishBackfill`. Running it on production needs approval.
 */
export const backfillQueues = internalMutation({
  args: {
    phase: phaseV,
    dryRun: v.optional(v.boolean()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const tally: Record<string, number> = {};
    const note = (queue: string) => {
      tally[queue] = (tally[queue] ?? 0) + 1;
    };
    const paginationOpts = { numItems: PAGE, cursor: args.cursor ?? null };
    if (args.phase === "orders") {
      const page = await ctx.db
        .query("fulfillmentOrders")
        .paginate(paginationOpts);
      for (const order of page.page) {
        if (order.queue !== undefined) continue;
        const { view } = await loadOrderFacts(ctx, order);
        note(
          view.exception ? `${view.queue}:${view.exception.kind}` : view.queue,
        );
        if (dryRun) continue;
        await moveCounted(ctx, "order", undefined, view.queue);
        await ctx.db.patch(order._id, { queue: view.queue });
      }
      return {
        phase: args.phase,
        dryRun,
        tally,
        continueCursor: page.continueCursor,
        isDone: page.isDone,
      };
    }
    if (args.phase === "tasks") {
      const page = await ctx.db
        .query("procurementTasks")
        .paginate(paginationOpts);
      for (const task of page.page) {
        if (task.queue !== undefined) continue;
        note(task.status);
        if (dryRun) continue;
        await moveCounted(ctx, "task", undefined, task.status);
        await ctx.db.patch(task._id, { queue: task.status });
      }
      return {
        phase: args.phase,
        dryRun,
        tally,
        continueCursor: page.continueCursor,
        isDone: page.isDone,
      };
    }
    const page = await ctx.db
      .query("storefrontOrders")
      .paginate(paginationOpts);
    for (const order of page.page) {
      if (order.queue !== undefined) continue;
      const held =
        Boolean(order.squarePaymentId) &&
        order.status === "processing" &&
        !order.fulfillmentOrderId;
      note(held ? "held" : "accepted");
      if (dryRun) continue;
      const queue = held ? ("held" as const) : ("accepted" as const);
      await moveCounted(ctx, "checkout", undefined, queue);
      await ctx.db.patch(order._id, {
        queue,
        ...(held
          ? {
              fulfillmentHold: {
                reason: "legacy_missing_fulfillment",
                detail: "Paid before fulfillment was recorded with the order.",
                at: Date.now(),
              },
            }
          : {}),
      });
    }
    return {
      phase: args.phase,
      dryRun,
      tally,
      continueCursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

export const finishBackfill = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    if (args.dryRun ?? true) return { initialized: false, dryRun: true };
    const missingOrder = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_queue", (q) => q.eq("queue", undefined))
      .first();
    const missingTask = await ctx.db
      .query("procurementTasks")
      .withIndex("by_queue", (q) => q.eq("queue", undefined))
      .first();
    const missingCheckout = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_queue", (q) => q.eq("queue", undefined))
      .first();
    if (missingOrder || missingTask || missingCheckout)
      return {
        initialized: false,
        dryRun: false,
        reason: "backfill_incomplete" as const,
      };
    await markInitialized(ctx);
    return { initialized: true, dryRun: false };
  },
});

/**
 * Writes line rows for storefront orders recorded before the lines table.
 * WooCommerce orders get theirs from the order sync. Dry run by default. A
 * repeat finds nothing to write. Follow `continueCursor` until `isDone`.
 */
export const backfillOrderLines = internalMutation({
  args: {
    dryRun: v.optional(v.boolean()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const page = await ctx.db
      .query("storefrontOrders")
      .paginate({ numItems: PAGE, cursor: args.cursor ?? null });
    let orders = 0;
    let written = 0;
    for (const order of page.page) {
      if (order.wooCommerceId !== undefined) continue;
      orders += 1;
      if (dryRun) continue;
      if (await writeOrderLines(ctx, order, await linesFromItems(ctx, order))) written += 1;
    }
    return { dryRun, orders, written, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});
