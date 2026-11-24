import { v } from "convex/values";

import { internal } from "./_generated/api";
import { publicQuery, staffMutation, staffQuery } from "./lib/access";
import {
  catalogItemValidator,
  catalogPageValidator,
  catalogSortValidator,
  loadCatalogPage,
  loadCatalogStats,
  loadFacets,
  loadFeaturedListings,
  loadListingBySlug,
  loadListingsByIds,
  loadSitemapListings,
  searchListings,
  searchListingsPage,
  stockFilterValidator,
} from "./lib/catalog";
import { writeListing } from "./lib/listings";

const facetItemValidator = v.object({
  slug: v.string(),
  title: v.string(),
  productCount: v.number(),
});

export const list = staffQuery({
  args: {},
  handler: async (ctx) => {
    const storefronts = await ctx.db.query("storefronts").take(64);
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

export const getBySlug = staffQuery({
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

export const stats = publicQuery({
  args: { storefrontSlug: v.string() },
  returns: v.object({
    listingCount: v.number(),
    inStockCount: v.number(),
    brandCount: v.number(),
  }),
  handler: async (ctx, args) => {
    return await loadCatalogStats(ctx, args.storefrontSlug);
  },
});

export const upsert = staffMutation({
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
      .withIndex("by_slug", (q) =>
        q.eq("slug", args.clientSlug.trim().toLowerCase()),
      )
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
      if (existing.clientId !== client._id || existing.status !== fields.status)
        await ctx.scheduler.runAfter(0, internal.migrations.convergeListings, {});
      return existing._id;
    }

    const storefrontId = await ctx.db.insert("storefronts", {
      ...fields,
      activeListingCount: 0,
      inStockListingCount: 0,
      nextListIndex: 0,
    });
    await ctx.scheduler.runAfter(0, internal.migrations.convergeListings, {});
    return storefrontId;
  },
});

/** Sets a SKU's retail price on one storefront. The listing shows only when the storefront's client is offered the SKU; `active` is accepted for older callers and ignored. */
export const upsertListing = staffMutation({
  args: {
    storefrontSlug: v.string(),
    sku: v.string(),
    retailPrice: v.number(),
    active: v.optional(v.boolean()),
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
    if (!storefront)
      throw new Error(`Unknown storefront ${args.storefrontSlug}`);

    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", args.sku.trim()))
      .unique();
    if (!sku) throw new Error(`Unknown SKU ${args.sku}`);

    return await writeListing(ctx, {
      storefront,
      sku,
      retailPrice: args.retailPrice,
    });
  },
});

export const catalogPage = publicQuery({
  args: {
    storefrontSlug: v.string(),
    now: v.number(),
    page: v.optional(v.number()),
    pageSize: v.optional(v.number()),
    sort: v.optional(catalogSortValidator),
    categorySlug: v.optional(v.string()),
    brandSlug: v.optional(v.string()),
    stock: v.optional(stockFilterValidator),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: catalogPageValidator,
  handler: async (ctx, args) => {
    return await loadCatalogPage(ctx, {
      storefrontSlug: args.storefrontSlug,
      now: args.now,
      page: args.page ?? 1,
      pageSize: args.pageSize ?? 48,
      sort: args.sort ?? "title-asc",
      categorySlug: args.categorySlug,
      brandSlug: args.brandSlug,
      stock: args.stock,
      cursor: args.cursor,
      includeWholesale: false,
    });
  },
});

/** The storefront catalog with each listing's wholesale cost, for merchandisers on /manage. */
export const manageCatalogPage = staffQuery({
  args: {
    storefrontSlug: v.string(),
    now: v.number(),
    page: v.optional(v.number()),
    pageSize: v.optional(v.number()),
    sort: v.optional(catalogSortValidator),
    categorySlug: v.optional(v.string()),
    brandSlug: v.optional(v.string()),
    stock: v.optional(stockFilterValidator),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: catalogPageValidator,
  handler: async (ctx, args) => {
    return await loadCatalogPage(ctx, {
      storefrontSlug: args.storefrontSlug,
      now: args.now,
      page: args.page ?? 1,
      pageSize: args.pageSize ?? 48,
      sort: args.sort ?? "title-asc",
      categorySlug: args.categorySlug,
      brandSlug: args.brandSlug,
      stock: args.stock,
      cursor: args.cursor,
      includeWholesale: true,
    });
  },
});

export const getListingBySlug = publicQuery({
  args: {
    storefrontSlug: v.string(),
    slug: v.string(),
    now: v.number(),
  },
  returns: v.union(catalogItemValidator, v.null()),
  handler: async (ctx, args) => {
    return await loadListingBySlug(
      ctx,
      args.storefrontSlug,
      args.slug,
      args.now,
    );
  },
});

export const getListingsByIds = publicQuery({
  args: {
    storefrontSlug: v.string(),
    skuIds: v.array(v.string()),
    now: v.number(),
  },
  returns: v.array(catalogItemValidator),
  handler: async (ctx, args) => {
    return await loadListingsByIds(
      ctx,
      args.storefrontSlug,
      args.skuIds,
      args.now,
    );
  },
});

export const search = publicQuery({
  args: {
    storefrontSlug: v.string(),
    query: v.string(),
    limit: v.number(),
    now: v.number(),
  },
  returns: v.array(catalogItemValidator),
  handler: async (ctx, args) => {
    return await searchListings(
      ctx,
      args.storefrontSlug,
      args.query,
      args.limit,
      args.now,
    );
  },
});

export const searchPage = publicQuery({
  args: {
    storefrontSlug: v.string(),
    query: v.string(),
    cursor: v.union(v.string(), v.null()),
    now: v.number(),
  },
  returns: v.object({
    products: v.array(catalogItemValidator),
    isDone: v.boolean(),
    continueCursor: v.string(),
  }),
  handler: async (ctx, args) => await searchListingsPage(ctx, args),
});

export const facets = publicQuery({
  args: { storefrontSlug: v.string(), now: v.number() },
  returns: v.object({
    brands: v.array(facetItemValidator),
    categories: v.array(facetItemValidator),
  }),
  handler: async (ctx) => {
    return await loadFacets(ctx);
  },
});

export const featured = publicQuery({
  args: {
    storefrontSlug: v.string(),
    now: v.number(),
    limit: v.optional(v.number()),
  },
  returns: v.array(catalogItemValidator),
  handler: async (ctx, args) => {
    return await loadFeaturedListings(
      ctx,
      args.storefrontSlug,
      args.limit ?? 8,
      args.now,
    );
  },
});

export const sitemapPage = publicQuery({
  args: {
    storefrontSlug: v.string(),
    pageIndex: v.number(),
    pageSize: v.number(),
  },
  returns: v.array(v.object({ slug: v.string() })),
  handler: async (ctx, args) => {
    return await loadSitemapListings(
      ctx,
      args.storefrontSlug,
      args.pageIndex,
      args.pageSize,
    );
  },
});
