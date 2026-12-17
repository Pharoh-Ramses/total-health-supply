import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { staffQuery } from "./lib/access";
import { attachSkuToCategory, syncListingsForSku } from "./lib/listings";
import { ensureProductForSku, syncProduct, syncStorefrontProduct } from "./lib/products";

const STITCH_PAGE_SIZE = 25;

export const progress = staffQuery({
  args: {},
  returns: v.object({
    expectedSkus: v.number(),
    thsListingCount: v.number(),
    storefrontReady: v.boolean(),
  }),
  handler: async (ctx) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    const lastSku = await ctx.db
      .query("skus")
      .withIndex("by_import_list_index")
      .order("desc")
      .take(1);
    const expectedSkus =
      lastSku[0]?.importListIndex != null ? lastSku[0].importListIndex + 1 : 0;
    return {
      expectedSkus,
      thsListingCount: storefront?.activeListingCount ?? 0,
      storefrontReady: Boolean(storefront),
    };
  },
});

export const linkCategoryParents = internalMutation({
  args: {},
  returns: v.object({ patched: v.number() }),
  handler: async (ctx) => {
    const categories = await ctx.db.query("categories").take(1024);
    const byWooId = new Map(
      categories
        .filter((category) => category.wooCommerceId != null)
        .map((category) => [category.wooCommerceId!, category]),
    );
    let patched = 0;
    for (const category of categories) {
      const parentWooId = category.parentWooCommerceId;
      if (parentWooId == null) continue;
      const parent = byWooId.get(parentWooId);
      if (!parent || parent._id === category._id) continue;
      if (category.parentId !== parent._id || category.isRoot) {
        await ctx.db.patch(category._id, {
          parentId: parent._id,
          isRoot: false,
        });
        patched += 1;
      }
    }
    await ctx.scheduler.runAfter(0, internal.importWoo.stitchPage, {
      cursor: null,
      processed: 0,
      listed: 0,
    });
    return { patched };
  },
});

export const stitchPage = internalMutation({
  args: {
    cursor: v.union(v.string(), v.null()),
    processed: v.number(),
    listed: v.number(),
  },
  returns: v.object({
    processed: v.number(),
    isDone: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    if (!storefront) {
      throw new Error("THS storefront is missing. Run seed.demo before importing.");
    }

    const page = await ctx.db
      .query("skus")
      .withIndex("by_import_list_index")
      .order("asc")
      .paginate({ numItems: STITCH_PAGE_SIZE, cursor: args.cursor });

    const groups = new Set<Id<"products">>();
    for (const sku of page.page) {
      if (sku.importListIndex == null || sku.wooRetailPrice == null) continue;
      if (!(sku.wooRetailPrice >= 0)) continue;

      for (const wooCategoryId of sku.wooCategoryIds ?? []) {
        const category = await ctx.db
          .query("categories")
          .withIndex("by_woo_commerce_id", (q) =>
            q.eq("wooCommerceId", wooCategoryId),
          )
          .first();
        if (category) await attachSkuToCategory(ctx, sku._id, category._id);
      }

      const product = await ensureProductForSku(ctx, sku);
      groups.add(product._id);
      await syncListingsForSku(ctx, sku._id, { storefronts: [storefront], skipProductSync: true });
    }

    for (const group of groups) {
      await syncProduct(ctx, group);
      await syncStorefrontProduct(ctx, storefront, group);
    }

    const processed = args.processed + page.page.length;
    const listed = (await ctx.db.get(storefront._id))?.activeListingCount ?? 0;
    if (page.isDone) {
      console.log(`Woo stitch complete: ${processed} SKUs checked, ${listed} active THS listings`);
    } else {
      await ctx.scheduler.runAfter(0, internal.importWoo.stitchPage, {
        cursor: page.continueCursor,
        processed,
        listed,
      });
      if (processed % 400 === 0) {
        console.log(`Woo stitch progress: ${processed} SKUs`);
      }
    }

    return { processed, isDone: page.isDone };
  },
});

export const startStitch = internalMutation({
  args: {},
  returns: v.object({ started: v.boolean() }),
  handler: async (ctx) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    if (!storefront) {
      throw new Error("THS storefront is missing. Run seed.demo before importing.");
    }
    await ctx.scheduler.runAfter(0, internal.importWoo.linkCategoryParents, {});
    return { started: true };
  },
});
