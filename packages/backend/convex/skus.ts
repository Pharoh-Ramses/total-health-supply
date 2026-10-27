import { v } from "convex/values";

import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { slugify, syncListingsForSku } from "./lib/listings";

export const list = query({
  args: {
    distributionClass: v.optional(
      v.union(
        v.literal("otc"),
        v.literal("provider_only"),
        v.literal("unclassified"),
      ),
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 200);
    const docs = args.distributionClass
      ? await ctx.db
          .query("skus")
          .withIndex("by_distribution_class", (q) =>
            q.eq("distributionClass", args.distributionClass!),
          )
          .take(limit)
      : await ctx.db.query("skus").take(limit);

    return docs.sort((a, b) => a.sku.localeCompare(b.sku));
  },
});

export const getBySku = query({
  args: { sku: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", args.sku))
      .unique();
  },
});

export const upsert = mutation({
  args: {
    sku: v.string(),
    title: v.string(),
    slug: v.optional(v.string()),
    description: v.optional(v.string()),
    brand: v.optional(v.string()),
    distributionClass: v.union(
      v.literal("otc"),
      v.literal("provider_only"),
      v.literal("unclassified"),
    ),
    status: v.optional(
      v.union(v.literal("active"), v.literal("draft"), v.literal("archived")),
    ),
    qboItemId: v.optional(v.string()),
    qbOnHand: v.optional(v.number()),
    imageUrl: v.optional(v.string()),
    wooCommerceId: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const sku = args.sku.trim();
    const existing = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", sku))
      .unique();

    const fields = {
      sku,
      title: args.title.trim(),
      slug: (args.slug?.trim() || slugify(args.title) || slugify(sku)).slice(0, 80),
      description: args.description,
      brand: args.brand,
      distributionClass: args.distributionClass,
      status: args.status ?? "active",
      qboItemId: args.qboItemId,
      imageUrl: args.imageUrl,
      wooCommerceId: args.wooCommerceId,
    };

    if (existing) {
      await ctx.db.patch(existing._id, {
        ...fields,
        ...(args.qbOnHand !== undefined ? { qbOnHand: args.qbOnHand } : {}),
      });
      await syncListingsForSku(ctx, existing._id);
      return existing._id;
    }

    return await ctx.db.insert("skus", {
      ...fields,
      qbOnHand: args.qbOnHand ?? 0,
    });
  },
});

/** One-time bootstrap: SKUs with no QuickBooks quantity inherit MAIN on-hand. */
export const backfillQbOnHand = mutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    numItems: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const main = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "MAIN"))
      .unique();

    const page = await ctx.db.query("skus").paginate({
      numItems: Math.min(Math.max(args.numItems ?? 50, 1), 100),
      cursor: args.cursor ?? null,
    });

    let updated = 0;
    for (const sku of page.page) {
      if (sku.qbOnHand !== undefined) continue;
      let onHand = 0;
      if (main) {
        const level = await ctx.db
          .query("inventoryLevels")
          .withIndex("by_sku_location", (q) =>
            q.eq("skuId", sku._id).eq("locationId", main._id),
          )
          .unique();
        onHand = level?.onHand ?? 0;
      }
      await ctx.db.patch(sku._id, { qbOnHand: onHand });
      updated += 1;
    }

    return {
      updated,
      continueCursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

export const setDistributionClass = mutation({
  args: {
    skuId: v.id("skus"),
    distributionClass: v.union(
      v.literal("otc"),
      v.literal("provider_only"),
      v.literal("unclassified"),
    ),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.skuId as Id<"skus">, {
      distributionClass: args.distributionClass,
    });
    await syncListingsForSku(ctx, args.skuId);
  },
});
