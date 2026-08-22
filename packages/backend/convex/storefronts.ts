import { v } from "convex/values";

import { mutation, query } from "./_generated/server";
import { catalogItemValidator, loadStorefrontCatalog } from "./lib/catalog";
import { canListDistributionClass } from "./lib/domain";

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
  args: {
    storefrontSlug: v.string(),
    now: v.number(),
  },
  returns: v.array(catalogItemValidator),
  handler: async (ctx, args) => {
    return await loadStorefrontCatalog(ctx, args.storefrontSlug, args.now);
  },
});

export const getListingBySlug = query({
  args: {
    storefrontSlug: v.string(),
    slug: v.string(),
    now: v.number(),
  },
  returns: v.union(catalogItemValidator, v.null()),
  handler: async (ctx, args) => {
    const rows = await loadStorefrontCatalog(ctx, args.storefrontSlug, args.now);
    return rows.find((row) => row.slug === args.slug) ?? null;
  },
});

export const getListingsByIds = query({
  args: {
    storefrontSlug: v.string(),
    skuIds: v.array(v.string()),
    now: v.number(),
  },
  returns: v.array(catalogItemValidator),
  handler: async (ctx, args) => {
    const wanted = new Set(args.skuIds);
    const rows = await loadStorefrontCatalog(ctx, args.storefrontSlug, args.now);
    return rows.filter((row) => wanted.has(row.skuId));
  },
});

export const search = query({
  args: {
    storefrontSlug: v.string(),
    query: v.string(),
    limit: v.number(),
    now: v.number(),
  },
  returns: v.array(catalogItemValidator),
  handler: async (ctx, args) => {
    const needle = args.query.trim().toLowerCase();
    if (needle.length < 2) return [];

    const rows = await loadStorefrontCatalog(ctx, args.storefrontSlug, args.now);
    return rows
      .filter((row) => {
        return (
          row.title.toLowerCase().includes(needle) ||
          row.sku.toLowerCase().includes(needle) ||
          (row.brand ?? "").toLowerCase().includes(needle) ||
          row.slug.toLowerCase().includes(needle)
        );
      })
      .slice(0, Math.min(Math.max(args.limit, 1), 48));
  },
});

const facetItemValidator = v.object({
  slug: v.string(),
  title: v.string(),
  productCount: v.number(),
});

export const facets = query({
  args: { storefrontSlug: v.string(), now: v.number() },
  returns: v.object({
    brands: v.array(facetItemValidator),
    categories: v.array(facetItemValidator),
  }),
  handler: async (ctx, args) => {
    const rows = await loadStorefrontCatalog(ctx, args.storefrontSlug, args.now);
    const brands = new Map<string, { title: string; productCount: number }>();
    const categories = new Map<string, { title: string; productCount: number }>();

    for (const row of rows) {
      if (row.brand) {
        const slug = slugifyFacet(row.brand);
        const current = brands.get(slug);
        brands.set(slug, {
          title: row.brand,
          productCount: (current?.productCount ?? 0) + 1,
        });
      }

      if (row.distributionClass === "unclassified") continue;
      const slug =
        row.distributionClass === "provider_only" ? "provider-only" : "otc";
      const title =
        row.distributionClass === "provider_only"
          ? "Provider-only"
          : "Over-the-counter";
      const current = categories.get(slug);
      categories.set(slug, {
        title,
        productCount: (current?.productCount ?? 0) + 1,
      });
    }

    return {
      brands: [...brands.entries()]
        .map(([slug, value]) => ({ slug, ...value }))
        .sort((a, b) => a.title.localeCompare(b.title)),
      categories: [...categories.entries()]
        .map(([slug, value]) => ({ slug, ...value }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    };
  },
});

function slugifyFacet(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
