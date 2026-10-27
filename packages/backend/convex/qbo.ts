import { v } from "convex/values";

import { query } from "./_generated/server";

export const itemIdsForSkus = query({
  args: { skus: v.array(v.string()) },
  handler: async (ctx, args) => {
    const codes = [...new Set(args.skus.map((sku) => sku.trim()).filter(Boolean))].slice(
      0,
      100,
    );
    return await Promise.all(
      codes.map(async (sku) => {
        const doc = await ctx.db
          .query("skus")
          .withIndex("by_sku", (q) => q.eq("sku", sku))
          .unique();
        return {
          sku,
          qboItemId: doc?.qboItemId ?? null,
        };
      }),
    );
  },
});
