import { v } from "convex/values";

import { mutation } from "./_generated/server";

/** Sets paymentStatus to paid. A second call leaves the order unchanged. */
export const markPaid = mutation({
  args: { orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) throw new Error("Order not found.");
    if (order.paymentStatus === "paid") return order._id;
    await ctx.db.patch(order._id, { paymentStatus: "paid" });
    return order._id;
  },
});
