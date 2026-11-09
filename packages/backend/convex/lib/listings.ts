import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { availableQuantity } from "./domain";

export const MAX_LISTING_CATEGORIES = 16;
const MAX_SEARCH_TEXT = 500;

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function brandSlug(brand: string | undefined | null): string {
  if (!brand?.trim()) return "";
  return slugify(brand);
}

export function searchTextForSku(
  sku: Pick<Doc<"skus">, "sku" | "title" | "slug" | "brand">,
  categories: Array<{ slug: string; title: string }>,
): string {
  return [
    sku.sku,
    sku.title,
    sku.slug,
    sku.brand ?? "",
    ...categories.map((category) => `${category.title} ${category.slug}`),
  ]
    .join(" ")
    .toLowerCase()
    .slice(0, MAX_SEARCH_TEXT);
}

export async function stockForSku(
  ctx: QueryCtx | MutationCtx,
  skuId: Id<"skus">,
) {
  const levels = await ctx.db
    .query("inventoryLevels")
    .withIndex("by_sku", (q) => q.eq("skuId", skuId))
    .take(16);
  const onHand = levels.reduce((sum, level) => sum + level.onHand, 0);
  const reserved = levels.reduce((sum, level) => sum + level.reserved, 0);
  const available = availableQuantity({ onHand, reserved });
  return { onHand, reserved, available, inStock: available > 0 };
}

export async function categoriesForSku(
  ctx: QueryCtx | MutationCtx,
  skuId: Id<"skus">,
): Promise<Array<{ slug: string; title: string }>> {
  const memberships = await ctx.db
    .query("skuCategories")
    .withIndex("by_sku", (q) => q.eq("skuId", skuId))
    .take(MAX_LISTING_CATEGORIES);
  const categories: Array<{ slug: string; title: string }> = [];
  for (const membership of memberships) {
    const category = await ctx.db.get(membership.categoryId);
    if (category) {
      categories.push({ slug: category.slug, title: category.title });
    }
  }
  return categories;
}

type ListingSnapshot = {
  sku: string;
  slug: string;
  title: string;
  brand: string | undefined;
  brandSlug: string;
  imageUrl: string | undefined;
  distributionClass: Doc<"skus">["distributionClass"];
  searchText: string;
  onHand: number;
  reserved: number;
  available: number;
  inStock: boolean;
  categories: Array<{ slug: string; title: string }>;
};

async function listingSnapshot(
  ctx: MutationCtx,
  sku: Doc<"skus">,
): Promise<ListingSnapshot> {
  const categories = await categoriesForSku(ctx, sku._id);
  const stock = await stockForSku(ctx, sku._id);
  return {
    sku: sku.sku,
    slug: sku.slug,
    title: sku.title,
    brand: sku.brand,
    brandSlug: brandSlug(sku.brand),
    imageUrl: sku.photo?.url ?? sku.imageUrl,
    distributionClass: sku.distributionClass,
    searchText: searchTextForSku(sku, categories),
    ...stock,
    categories,
  };
}

async function bumpStorefrontCounts(
  ctx: MutationCtx,
  storefrontId: Id<"storefronts">,
  delta: { active?: number; inStock?: number },
) {
  const storefront = await ctx.db.get(storefrontId);
  if (!storefront) return;
  await ctx.db.patch(storefrontId, {
    activeListingCount: Math.max(
      0,
      (storefront.activeListingCount ?? 0) + (delta.active ?? 0),
    ),
    inStockListingCount: Math.max(
      0,
      (storefront.inStockListingCount ?? 0) + (delta.inStock ?? 0),
    ),
  });
}

async function bumpBrandCount(
  ctx: MutationCtx,
  slug: string,
  title: string | undefined,
  delta: number,
) {
  if (!slug || delta === 0) return;
  const existing = await ctx.db
    .query("brands")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
  if (!existing) {
    if (delta > 0 && title?.trim()) {
      await ctx.db.insert("brands", {
        slug,
        title: title.trim(),
        productCount: delta,
      });
    }
    return;
  }
  await ctx.db.patch(existing._id, {
    productCount: Math.max(0, existing.productCount + delta),
  });
}

function listedInStockDelta(
  wasActive: boolean,
  wasInStock: boolean,
  isActive: boolean,
  isInStock: boolean,
) {
  return {
    active: (isActive ? 1 : 0) - (wasActive ? 1 : 0),
    inStock:
      (isActive && isInStock ? 1 : 0) - (wasActive && wasInStock ? 1 : 0),
  };
}

export async function syncListingsForSku(
  ctx: MutationCtx,
  skuId: Id<"skus">,
) {
  const sku = await ctx.db.get(skuId);
  if (!sku) return;
  const snapshot = await listingSnapshot(ctx, sku);
  const listings = await ctx.db
    .query("storefrontListings")
    .withIndex("by_sku", (q) => q.eq("skuId", skuId))
    .take(32);

  for (const listing of listings) {
    const counts = listedInStockDelta(
      listing.active,
      listing.inStock,
      listing.active,
      snapshot.inStock,
    );
    if (counts.active !== 0 || counts.inStock !== 0) {
      await bumpStorefrontCounts(ctx, listing.storefrontId, counts);
    }
    if (listing.active && listing.brandSlug !== snapshot.brandSlug) {
      const storefront = await ctx.db.get(listing.storefrontId);
      if (storefront?.slug === "ths") {
        await bumpBrandCount(ctx, listing.brandSlug, listing.brand, -1);
        await bumpBrandCount(ctx, snapshot.brandSlug, snapshot.brand, 1);
      }
    }
    await ctx.db.patch(listing._id, snapshot);
  }
}

export async function writeListing(
  ctx: MutationCtx,
  args: {
    storefront: Doc<"storefronts">;
    sku: Doc<"skus">;
    retailPrice: number;
    active: boolean;
  },
) {
  const snapshot = await listingSnapshot(ctx, args.sku);
  const existing = await ctx.db
    .query("storefrontListings")
    .withIndex("by_storefront_sku", (q) =>
      q.eq("storefrontId", args.storefront._id).eq("skuId", args.sku._id),
    )
    .unique();

  if (existing) {
    const counts = listedInStockDelta(
      existing.active,
      existing.inStock,
      args.active,
      snapshot.inStock,
    );
    if (counts.active !== 0 || counts.inStock !== 0) {
      await bumpStorefrontCounts(ctx, args.storefront._id, counts);
    }
    if (existing.active && !args.active) {
      if (args.storefront.slug === "ths") {
        await bumpBrandCount(ctx, existing.brandSlug, existing.brand, -1);
      }
    } else if (!existing.active && args.active) {
      if (args.storefront.slug === "ths") {
        await bumpBrandCount(ctx, snapshot.brandSlug, snapshot.brand, 1);
      }
    } else if (args.active && existing.brandSlug !== snapshot.brandSlug) {
      if (args.storefront.slug === "ths") {
        await bumpBrandCount(ctx, existing.brandSlug, existing.brand, -1);
        await bumpBrandCount(ctx, snapshot.brandSlug, snapshot.brand, 1);
      }
    }
    await ctx.db.patch(existing._id, {
      ...snapshot,
      retailPrice: args.retailPrice,
      active: args.active,
    });
    return existing._id;
  }

  const storefront = await ctx.db.get(args.storefront._id);
  const listIndex = storefront?.nextListIndex ?? 0;
  await ctx.db.patch(args.storefront._id, { nextListIndex: listIndex + 1 });
  if (args.active) {
    await bumpStorefrontCounts(ctx, args.storefront._id, {
      active: 1,
      inStock: snapshot.inStock ? 1 : 0,
    });
    if (args.storefront.slug === "ths") {
      await bumpBrandCount(ctx, snapshot.brandSlug, snapshot.brand, 1);
    }
  }

  return await ctx.db.insert("storefrontListings", {
    storefrontId: args.storefront._id,
    skuId: args.sku._id,
    retailPrice: args.retailPrice,
    active: args.active,
    listIndex,
    ...snapshot,
  });
}

export async function ensureCategory(
  ctx: MutationCtx,
  input: {
    slug: string;
    title: string;
    isRoot: boolean;
    parentId?: Id<"categories">;
    description?: string;
  },
) {
  const slug = slugify(input.slug);
  const existing = await ctx.db
    .query("categories")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
  const fields = {
    slug,
    title: input.title.trim(),
    isRoot: input.isRoot,
    parentId: input.parentId,
    description: input.description,
  };
  if (existing) {
    await ctx.db.patch(existing._id, fields);
    return existing._id;
  }
  return await ctx.db.insert("categories", { ...fields, productCount: 0 });
}

export async function ensureBrand(
  ctx: MutationCtx,
  input: { title: string; slug?: string },
) {
  const title = input.title.trim();
  const slug = slugify(input.slug ?? title);
  const existing = await ctx.db
    .query("brands")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
  if (existing) {
    await ctx.db.patch(existing._id, { title });
    return existing._id;
  }
  return await ctx.db.insert("brands", { slug, title, productCount: 0 });
}

export async function attachSkuToCategory(
  ctx: MutationCtx,
  skuId: Id<"skus">,
  categoryId: Id<"categories">,
) {
  const existing = await ctx.db
    .query("skuCategories")
    .withIndex("by_sku_id_and_category_id", (q) =>
      q.eq("skuId", skuId).eq("categoryId", categoryId),
    )
    .unique();
  if (existing) return;

  const category = await ctx.db.get(categoryId);
  if (!category) throw new Error("Unknown category");

  await ctx.db.insert("skuCategories", {
    skuId,
    categoryId,
    listIndex: category.productCount,
  });
  await ctx.db.patch(categoryId, { productCount: category.productCount + 1 });
}

export async function assignDenseListIndexes(
  ctx: MutationCtx,
  storefrontId: Id<"storefronts">,
) {
  const listings = await ctx.db
    .query("storefrontListings")
    .withIndex("by_storefront", (q) => q.eq("storefrontId", storefrontId))
    .take(64);
  listings.sort((a, b) => a.title.localeCompare(b.title));
  for (let index = 0; index < listings.length; index += 1) {
    const listing = listings[index];
    if (listing && listing.listIndex !== index) {
      await ctx.db.patch(listing._id, { listIndex: index });
    }
  }
  await ctx.db.patch(storefrontId, { nextListIndex: listings.length });
}

export async function assignDenseCategoryIndexes(
  ctx: MutationCtx,
  categoryId: Id<"categories">,
) {
  const memberships = await ctx.db
    .query("skuCategories")
    .withIndex("by_category_id", (q) => q.eq("categoryId", categoryId))
    .take(64);
  const ranked: Array<{ id: Id<"skuCategories">; title: string }> = [];
  for (const membership of memberships) {
    const sku = await ctx.db.get(membership.skuId);
    if (sku) ranked.push({ id: membership._id, title: sku.title });
  }
  ranked.sort((a, b) => a.title.localeCompare(b.title));
  for (let index = 0; index < ranked.length; index += 1) {
    const row = ranked[index];
    if (row) {
      await ctx.db.patch(row.id, { listIndex: index });
    }
  }
}
