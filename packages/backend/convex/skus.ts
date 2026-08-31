import { v } from "convex/values";

import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { slugify, syncListingsForSku } from "./lib/listings";
import { requireStaff } from "./lib/staff";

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
    await requireStaff(ctx);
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
    await requireStaff(ctx);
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
    imageUrl: v.optional(v.string()),
    wooCommerceId: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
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
      await ctx.db.patch(existing._id, fields);
      await syncListingsForSku(ctx, existing._id);
      return existing._id;
    }

    return await ctx.db.insert("skus", fields);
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
    await requireStaff(ctx);
    await ctx.db.patch(args.skuId as Id<"skus">, {
      distributionClass: args.distributionClass,
    });
    await syncListingsForSku(ctx, args.skuId);
  },
});
