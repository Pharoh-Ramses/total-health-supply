import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { staffQuery } from "./lib/access";
import { brandSlug, clientOffers, searchTextForSku } from "./lib/listings";

const STITCH_PAGE_SIZE = 40;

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
    const client = await ctx.db.get(storefront.clientId);

    const page = await ctx.db
      .query("skus")
      .withIndex("by_import_list_index")
      .order("asc")
      .paginate({ numItems: STITCH_PAGE_SIZE, cursor: args.cursor });

    let listed = args.listed;
    for (const sku of page.page) {
      if (sku.importListIndex == null || sku.wooRetailPrice == null) continue;
      if (!(sku.wooRetailPrice >= 0)) continue;

      const listingCategories: Array<{ slug: string; title: string }> = [];
      for (const wooCategoryId of sku.wooCategoryIds ?? []) {
        const category = await ctx.db
          .query("categories")
          .withIndex("by_woo_commerce_id", (q) =>
            q.eq("wooCommerceId", wooCategoryId),
          )
          .first();
        if (!category) continue;

        const existingMembership = await ctx.db
          .query("skuCategories")
          .withIndex("by_sku_id_and_category_id", (q) =>
            q.eq("skuId", sku._id).eq("categoryId", category._id),
          )
          .first();
        if (!existingMembership) {
          await ctx.db.insert("skuCategories", {
            skuId: sku._id,
            categoryId: category._id,
            listIndex: category.productCount,
          });
          await ctx.db.patch(category._id, {
            productCount: category.productCount + 1,
          });
        }
        if (listingCategories.length < 16) {
          listingCategories.push({ slug: category.slug, title: category.title });
        }
      }

      const existingListing = await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", storefront._id).eq("skuId", sku._id),
        )
        .unique();

      const snapshot = {
        sku: sku.sku,
        slug: sku.slug,
        title: sku.title,
        brand: sku.brand,
        brandSlug: brandSlug(sku.brand),
        imageUrl: sku.imageUrl,
        distributionClass: sku.distributionClass,
        searchText: searchTextForSku(sku, listingCategories),
        retailPrice: sku.wooRetailPrice,
        onHand: 0,
        reserved: 0,
        available: 0,
        inStock: false,
        listIndex: sku.importListIndex,
        categories: listingCategories,
        active:
          storefront.status === "active" &&
          client !== null &&
          clientOffers(client, sku) &&
          sku.wooRetailPrice > 0,
      };
      if (snapshot.active) listed += 1;

      if (existingListing) {
        await ctx.db.patch(existingListing._id, snapshot);
      } else {
        await ctx.db.insert("storefrontListings", {
          storefrontId: storefront._id,
          skuId: sku._id,
          ...snapshot,
        });
      }
    }

    const processed = args.processed + page.page.length;
    await ctx.db.patch(storefront._id, {
      activeListingCount: listed,
      inStockListingCount: 0,
      nextListIndex: processed,
    });
    if (page.isDone) {
      console.log(`Woo stitch complete: ${listed} of ${processed} SKUs listed on THS`);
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
    await ctx.db.patch(storefront._id, {
      activeListingCount: 0,
      inStockListingCount: 0,
      nextListIndex: 0,
    });
    await ctx.scheduler.runAfter(0, internal.importWoo.linkCategoryParents, {});
    return { started: true };
  },
});
