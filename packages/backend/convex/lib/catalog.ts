import { v } from "convex/values";

import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { advertisedRetailPrice } from "./domain";
import { distributionClass } from "../schema";

export const catalogItemValidator = v.object({
  skuId: v.id("skus"),
  sku: v.string(),
  title: v.string(),
  slug: v.string(),
  description: v.union(v.string(), v.null()),
  brand: v.union(v.string(), v.null()),
  distributionClass,
  imageUrl: v.union(v.string(), v.null()),
  wholesalePrice: v.union(v.number(), v.null()),
  retailPrice: v.number(),
  advertisedPrice: v.number(),
  onHand: v.number(),
  reserved: v.number(),
  available: v.number(),
});

export type CatalogItem = {
  skuId: Id<"skus">;
  sku: string;
  title: string;
  slug: string;
  description: string | null;
  brand: string | null;
  distributionClass: "otc" | "provider_only" | "unclassified";
  imageUrl: string | null;
  wholesalePrice: number | null;
  retailPrice: number;
  advertisedPrice: number;
  onHand: number;
  reserved: number;
  available: number;
};

export async function loadStorefrontCatalog(
  ctx: QueryCtx,
  storefrontSlug: string,
  now: number,
): Promise<CatalogItem[]> {
  const storefront = await ctx.db
    .query("storefronts")
    .withIndex("by_slug", (q) =>
      q.eq("slug", storefrontSlug.trim().toLowerCase()),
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

  const promoInputs = promotions.map((promo) => ({
    enabled: promo.enabled,
    type: promo.type,
    percentOff: promo.percentOff,
    amountOff: promo.amountOff,
    skuId: promo.skuId ?? null,
    startsAt: promo.startsAt,
    endsAt: promo.endsAt,
  }));

  const rows: CatalogItem[] = [];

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
      skuId: sku._id,
      sku: sku.sku,
      title: sku.title,
      slug: sku.slug,
      description: sku.description ?? null,
      brand: sku.brand ?? null,
      distributionClass: sku.distributionClass,
      imageUrl: sku.imageUrl ?? null,
      wholesalePrice: wholesale?.unitPrice ?? null,
      retailPrice: listing.retailPrice,
      advertisedPrice: advertisedRetailPrice(
        listing.retailPrice,
        promoInputs,
        sku._id,
        now,
      ),
      onHand,
      reserved,
      available: Math.max(0, onHand - reserved),
    });
  }

  return rows.sort((a, b) => a.sku.localeCompare(b.sku));
}
