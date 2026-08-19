import { v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { advertisedRetailPrice, canListDistributionClass } from "./lib/domain";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const storefronts = await ctx.db.query("storefronts").collect();
    const rows = await Promise.all(
      storefronts.map(async (storefront) => {
        const client = await ctx.db.get(storefront.clientId);
        return {
          ...storefront,
          clientSlug: client?.slug ?? "unknown",
          clientName: client?.name ?? "Unknown client",
        };
      }),
    );
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug.trim().toLowerCase()))
      .unique();
    if (!storefront) return null;
    const client = await ctx.db.get(storefront.clientId);
    return { ...storefront, client };
  },
});

export const upsert = mutation({
  args: {
    slug: v.string(),
    name: v.string(),
    clientSlug: v.string(),
    status: v.optional(v.union(v.literal("active"), v.literal("paused"))),
    paymentNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const slug = args.slug.trim().toLowerCase();
    const client = await ctx.db
      .query("clients")
      .withIndex("by_slug", (q) => q.eq("slug", args.clientSlug.trim().toLowerCase()))
      .unique();
    if (!client) throw new Error(`Unknown client ${args.clientSlug}`);

    const existing = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();

    const fields = {
      slug,
      name: args.name.trim(),
      clientId: client._id,
      status: args.status ?? "active",
      paymentNote: args.paymentNote,
    };

    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }

    return await ctx.db.insert("storefronts", fields);
  },
});

export const upsertListing = mutation({
  args: {
    storefrontSlug: v.string(),
    sku: v.string(),
    retailPrice: v.number(),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    if (!(args.retailPrice >= 0)) {
      throw new Error("Retail price must be zero or greater.");
    }

    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) =>
        q.eq("slug", args.storefrontSlug.trim().toLowerCase()),
      )
      .unique();
    if (!storefront) throw new Error(`Unknown storefront ${args.storefrontSlug}`);

    const client = await ctx.db.get(storefront.clientId);
    if (!client) throw new Error("Storefront is missing a wholesale client.");

    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", args.sku.trim()))
      .unique();
    if (!sku) throw new Error(`Unknown SKU ${args.sku}`);

    const allowed = canListDistributionClass(sku.distributionClass, {
      listsOtc: client.listsOtc,
      listsProviderOnly: client.listsProviderOnly,
      kind: "client_storefront",
    });
    if (!allowed.ok) {
      throw new Error(allowed.reason);
    }

    const existing = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_sku", (q) =>
        q.eq("storefrontId", storefront._id).eq("skuId", sku._id),
      )
      .unique();

    const fields = {
      storefrontId: storefront._id,
      skuId: sku._id,
      retailPrice: args.retailPrice,
      active: args.active,
    };

    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }

    return await ctx.db.insert("storefrontListings", fields);
  },
});

export const catalog = query({
  args: { storefrontSlug: v.string() },
  handler: async (ctx, args) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) =>
        q.eq("slug", args.storefrontSlug.trim().toLowerCase()),
      )
      .unique();
    if (!storefront) return [];

    const client = await ctx.db.get(storefront.clientId);
    const listings = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront", (q) => q.eq("storefrontId", storefront._id))
      .collect();
    const promotions = await ctx.db
      .query("promotions")
      .withIndex("by_storefront", (q) => q.eq("storefrontId", storefront._id))
      .collect();

    const now = Date.now();
    const rows = [];

    for (const listing of listings) {
      if (!listing.active) continue;
      const sku = await ctx.db.get(listing.skuId);
      if (!sku || sku.status !== "active") continue;

      const wholesale = client
        ? await ctx.db
            .query("wholesalePrices")
            .withIndex("by_client_sku", (q) =>
              q.eq("clientId", client._id).eq("skuId", sku._id),
            )
            .unique()
        : null;

      const levels = await ctx.db
        .query("inventoryLevels")
        .withIndex("by_sku", (q) => q.eq("skuId", sku._id))
        .collect();
      const onHand = levels.reduce((sum, level) => sum + level.onHand, 0);
      const reserved = levels.reduce((sum, level) => sum + level.reserved, 0);

      rows.push({
        sku: sku.sku,
        title: sku.title,
        slug: sku.slug,
        distributionClass: sku.distributionClass,
        imageUrl: sku.imageUrl ?? null,
        wholesalePrice: wholesale?.unitPrice ?? null,
        retailPrice: listing.retailPrice,
        advertisedPrice: advertisedRetailPrice(
          listing.retailPrice,
          promotions.map((promo) => ({
            enabled: promo.enabled,
            type: promo.type,
            percentOff: promo.percentOff,
            amountOff: promo.amountOff,
            skuId: promo.skuId ?? null,
            startsAt: promo.startsAt,
            endsAt: promo.endsAt,
          })),
          sku._id,
          now,
        ),
        onHand,
        reserved,
        available: Math.max(0, onHand - reserved),
      });
    }

    return rows.sort((a, b) => a.sku.localeCompare(b.sku));
  },
});
