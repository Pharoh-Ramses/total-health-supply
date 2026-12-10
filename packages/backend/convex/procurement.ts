import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";

import { internalMutation } from "./_generated/server";
import { staffQuery } from "./lib/access";
import { actorV, refuse } from "./lib/command";
import { isReleasedForFulfillment, setTaskStatus } from "./lib/orderFlow";
import { procurementStatus } from "./schema";

/** Open demand by purchasing status. A task leaves "open" or "ordered" only when a delivery covers it or its order is cancelled. */
export const tasksPage = staffQuery({
  args: { status: procurementStatus, paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("procurementTasks")
      .withIndex("by_status", (q) => q.eq("status", args.status))
      .paginate(args.paginationOpts);
    const rows = await Promise.all(
      page.page.map(async (task) => {
        const [sku, order] = await Promise.all([ctx.db.get(task.skuId), ctx.db.get(task.orderId)]);
        const receivedQty = task.receivedQty ?? 0;
        return {
          _id: task._id,
          _creationTime: task._creationTime,
          status: task.status,
          note: task.note ?? null,
          quantity: task.quantity,
          receivedQty,
          remaining: Math.max(0, task.quantity - receivedQty),
          skuId: task.skuId,
          sku: sku?.sku ?? "unknown",
          title: sku?.title ?? "Unknown SKU",
          orderId: task.orderId,
          externalOrderId: order?.externalOrderId ?? "unknown",
          paid: order?.paymentStatus === "paid",
          releasedForFulfillment: order ? isReleasedForFulfillment(order) : false,
          paymentTerms: order?.paymentTerms ?? null,
        };
      }),
    );
    return { ...page, page: rows };
  },
});

export const markOrdered = internalMutation({
  args: { actor: actorV, taskId: v.id("procurementTasks") },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task) refuse("not_found", "Purchasing task not found.");
    if (task.status === "ordered") return { kind: "already_ordered" as const };
    if (task.status !== "open") refuse("not_open", "Only open purchasing tasks can be marked ordered.");
    const order = await ctx.db.get(task.orderId);
    if (!order || !isReleasedForFulfillment(order)) {
      refuse("unpaid", "Buy only for paid or Net 30 terms orders. This order is not paid.");
    }
    await setTaskStatus(ctx, task, "ordered");
    return { kind: "ordered" as const };
  },
});

export const saveNote = internalMutation({
  args: { actor: actorV, taskId: v.id("procurementTasks"), note: v.string() },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task) refuse("not_found", "Purchasing task not found.");
    await ctx.db.patch(task._id, { note: args.note.trim().slice(0, 500) });
    return { kind: "saved" as const };
  },
});
