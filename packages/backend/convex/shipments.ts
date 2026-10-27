import { v } from "convex/values";

import { query } from "./_generated/server";

export const getShipments = query({
  args: { orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("shipments")
      .withIndex("by_order", (q) => q.eq("orderId", args.orderId))
      .collect();
  },
});
