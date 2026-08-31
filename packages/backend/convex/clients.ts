import { v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { requireStaff } from "./lib/staff";

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireStaff(ctx);
    const clients = await ctx.db.query("clients").collect();
    return clients.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const upsert = mutation({
  args: {
    slug: v.string(),
    name: v.string(),
    status: v.optional(v.union(v.literal("active"), v.literal("paused"))),
    contactEmail: v.optional(v.string()),
    listsOtc: v.boolean(),
    listsProviderOnly: v.boolean(),
    packingSlipName: v.optional(v.string()),
    hideSupplierIdentity: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    const slug = args.slug.trim().toLowerCase();
    const existing = await ctx.db
      .query("clients")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();

    const fields = {
      slug,
      name: args.name.trim(),
      status: args.status ?? "active",
      contactEmail: args.contactEmail,
      listsOtc: args.listsOtc,
      listsProviderOnly: args.listsProviderOnly,
      packingSlipName: args.packingSlipName,
      hideSupplierIdentity: args.hideSupplierIdentity,
    };

    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }

    return await ctx.db.insert("clients", fields);
  },
});

export const setWholesalePrice = mutation({
  args: {
    clientSlug: v.string(),
    sku: v.string(),
    unitPrice: v.number(),
  },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    if (!(args.unitPrice >= 0)) {
      throw new Error("Wholesale price must be zero or greater.");
    }

    const client = await ctx.db
      .query("clients")
      .withIndex("by_slug", (q) => q.eq("slug", args.clientSlug.trim().toLowerCase()))
      .unique();
    if (!client) throw new Error(`Unknown client ${args.clientSlug}`);

    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", args.sku.trim()))
      .unique();
    if (!sku) throw new Error(`Unknown SKU ${args.sku}`);

    const existing = await ctx.db
      .query("wholesalePrices")
      .withIndex("by_client_sku", (q) =>
        q.eq("clientId", client._id).eq("skuId", sku._id),
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { unitPrice: args.unitPrice });
      return existing._id;
    }

    return await ctx.db.insert("wholesalePrices", {
      clientId: client._id,
      skuId: sku._id,
      unitPrice: args.unitPrice,
    });
  },
});

export const pricesForClient = query({
  args: { clientSlug: v.string() },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    const client = await ctx.db
      .query("clients")
      .withIndex("by_slug", (q) => q.eq("slug", args.clientSlug.trim().toLowerCase()))
      .unique();
    if (!client) return [];

    const prices = await ctx.db
      .query("wholesalePrices")
      .withIndex("by_client", (q) => q.eq("clientId", client._id))
      .collect();

    const rows = await Promise.all(
      prices.map(async (price) => {
        const sku = await ctx.db.get(price.skuId);
        return {
          ...price,
          sku: sku?.sku ?? "unknown",
          title: sku?.title ?? "Unknown SKU",
          distributionClass: sku?.distributionClass ?? "unclassified",
        };
      }),
    );

    return rows.sort((a, b) => a.sku.localeCompare(b.sku));
  },
});
