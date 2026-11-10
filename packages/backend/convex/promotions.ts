import { v } from "convex/values";

import { publicQuery, staffMutation } from "./lib/access";
import type { Id } from "./_generated/dataModel";

export const listForStorefront = publicQuery({
  args: { storefrontSlug: v.string() },
  handler: async (ctx, args) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) =>
        q.eq("slug", args.storefrontSlug.trim().toLowerCase()),
      )
      .unique();
    if (!storefront) return [];

    const promotions = await ctx.db
      .query("promotions")
      .withIndex("by_storefront", (q) => q.eq("storefrontId", storefront._id))
      .take(64);

    const rows = await Promise.all(
      promotions.map(async (promo) => {
        const sku = promo.skuId ? await ctx.db.get(promo.skuId) : null;
        return {
          ...promo,
          skuCode: sku?.sku ?? null,
          skuTitle: sku?.title ?? null,
        };
      }),
    );

    return rows.sort((a, b) => b.startsAt - a.startsAt);
  },
});

export const upsert = staffMutation({
  args: {
    storefrontSlug: v.string(),
    promotionId: v.optional(v.id("promotions")),
    name: v.string(),
    headline: v.string(),
    description: v.optional(v.string()),
    type: v.union(
      v.literal("percent_off"),
      v.literal("amount_off"),
      v.literal("sale_price"),
    ),
    percentOff: v.optional(v.number()),
    amountOff: v.optional(v.number()),
    sku: v.optional(v.string()),
    startsAt: v.number(),
    endsAt: v.optional(v.number()),
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) =>
        q.eq("slug", args.storefrontSlug.trim().toLowerCase()),
      )
      .unique();
    if (!storefront) throw new Error(`Unknown storefront ${args.storefrontSlug}`);

    let skuId: Id<"skus"> | undefined;
    if (args.sku?.trim()) {
      const sku = await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", args.sku!.trim()))
        .unique();
      if (!sku) throw new Error(`Unknown SKU ${args.sku}`);
      skuId = sku._id;
    }

    const fields = {
      storefrontId: storefront._id,
      name: args.name.trim(),
      headline: args.headline.trim(),
      description: args.description,
      type: args.type,
      percentOff: args.percentOff,
      amountOff: args.amountOff,
      skuId,
      startsAt: args.startsAt,
      endsAt: args.endsAt,
      enabled: args.enabled,
    };

    if (args.promotionId) {
      await ctx.db.patch(args.promotionId, fields);
      return args.promotionId;
    }

    return await ctx.db.insert("promotions", fields);
  },
});

export const setEnabled = staffMutation({
  args: {
    promotionId: v.id("promotions"),
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.promotionId, { enabled: args.enabled });
  },
});
