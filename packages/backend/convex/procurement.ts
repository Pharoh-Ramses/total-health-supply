import { v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { procurementStatus } from "./schema";

export const list = query({
  args: { status: procurementStatus },
  handler: async (ctx, args) => {
    const tasks = await ctx.db
      .query("procurementTasks")
      .withIndex("by_status", (q) => q.eq("status", args.status))
      .take(200);
    const rows = await Promise.all(
      tasks.map(async (task) => {
        const [sku, order] = await Promise.all([
          ctx.db.get(task.skuId),
          ctx.db.get(task.orderId),
        ]);
        return {
          ...task,
          sku: sku?.sku ?? "unknown",
          title: sku?.title ?? "Unknown SKU",
          externalOrderId: order?.externalOrderId ?? "unknown",
          orderStatus: order?.status ?? "missing",
        };
      }),
    );
    return rows.sort((a, b) => b._creationTime - a._creationTime);
  },
});

export const markOrdered = mutation({
  args: { taskId: v.id("procurementTasks") },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task) throw new Error("Procurement task not found.");
    if (task.status === "ordered") return task._id;
    if (task.status !== "open") {
      throw new Error("Only open procurement tasks can be marked ordered.");
    }
    await ctx.db.patch(task._id, { status: "ordered" });
    return task._id;
  },
});

/**
 * Records that the buy arrived. Does not change warehouse on-hand or qbOnHand;
 * those quantities move through inventory receive and the QuickBooks SKU field.
 */
export const markReceived = mutation({
  args: { taskId: v.id("procurementTasks") },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task) throw new Error("Procurement task not found.");
    if (task.status === "received") return task._id;
    if (task.status !== "ordered") {
      throw new Error("Only ordered procurement tasks can be marked received.");
    }
    await ctx.db.patch(task._id, { status: "received" });
    return task._id;
  },
});

export const saveNote = mutation({
  args: {
    taskId: v.id("procurementTasks"),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task) throw new Error("Procurement task not found.");
    await ctx.db.patch(task._id, { note: args.note.trim() });
    return task._id;
  },
});
