import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  evaluateClientOffer,
  resolveStorefrontPrice,
  type OfferDecision,
  type OverrideDecision,
  type PriceSource,
} from "./clientCatalog";
import { availableQuantity } from "./domain";
import { brandSlug, slugify } from "./productGrouping";
import { syncStorefrontProduct } from "./products";
import { sameValue } from "./sameValue";

export { brandSlug, slugify };

export const MAX_LISTING_CATEGORIES = 16;
const MAX_SEARCH_TEXT = 500;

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

export type ListingSnapshot = {
  productId: Id<"products"> | undefined;
  variantLabel: string | undefined;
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
    productId: sku.productId,
    variantLabel: sku.variantLabel,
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
  delta: { active: number; inStock: number },
) {
  const storefront = await ctx.db.get(storefrontId);
  if (!storefront) return;
  await ctx.db.patch(storefrontId, {
    activeListingCount: Math.max(
      0,
      (storefront.activeListingCount ?? 0) + delta.active,
    ),
    inStockListingCount: Math.max(
      0,
      (storefront.inStockListingCount ?? 0) + delta.inStock,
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

/**
 * Whether the WMS offers a SKU to a client connection. Delegates to
 * `evaluateClientOffer` while keeping 2-arg calls backward compatible.
 */
export function clientOffers(
  client: Pick<
    Doc<"clients">,
    "status" | "listsOtc" | "listsProviderOnly" | "catalogRule"
  >,
  sku: Pick<Doc<"skus">, "status" | "distributionClass">,
  context?: {
    skuBrandSlug?: string;
    skuCategorySlugs?: readonly string[];
    productOverride?: OverrideDecision | null;
    skuOverride?: OverrideDecision | null;
  },
): boolean {
  return evaluateClientOffer({
    client,
    sku,
    skuBrandSlug: context?.skuBrandSlug,
    skuCategorySlugs: context?.skuCategorySlugs,
    productOverride: context?.productOverride,
    skuOverride: context?.skuOverride,
  }).offered;
}

/** Loads any SKU and product overrides for a client and evaluates the offer rule. */
export async function loadClientOfferDecision(
  ctx: QueryCtx | MutationCtx,
  client: Doc<"clients">,
  sku: Doc<"skus">,
  snapshot: Pick<ListingSnapshot, "brandSlug" | "categories">,
): Promise<OfferDecision> {
  const [skuOverrideRow, productOverrideRow] = await Promise.all([
    ctx.db
      .query("clientCatalogOverrides")
      .withIndex("by_client_sku", (q) =>
        q.eq("clientId", client._id).eq("skuId", sku._id),
      )
      .unique(),
    sku.productId
      ? ctx.db
          .query("clientCatalogOverrides")
          .withIndex("by_client_product", (q) =>
            q.eq("clientId", client._id).eq("productId", sku.productId),
          )
          .unique()
      : Promise.resolve(null),
  ]);
  return evaluateClientOffer({
    client,
    sku,
    skuBrandSlug: snapshot.brandSlug,
    skuCategorySlugs: snapshot.categories.map((category) => category.slug),
    productOverride: productOverrideRow?.decision ?? null,
    skuOverride: skuOverrideRow?.decision ?? null,
  });
}

export async function loadThsRetailPriceForSku(
  ctx: QueryCtx | MutationCtx,
  sku: Pick<Doc<"skus">, "_id" | "wooRetailPrice">,
  thsStorefrontId: Id<"storefronts"> | null,
  preloadedListings?: readonly Doc<"storefrontListings">[],
): Promise<number | null> {
  if (thsStorefrontId) {
    const thsListing =
      preloadedListings?.find(
        (listing) => listing.storefrontId === thsStorefrontId,
      ) ??
      (await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", thsStorefrontId).eq("skuId", sku._id),
        )
        .unique());
    if (thsListing !== null) {
      return thsListing.retailPrice > 0 ? thsListing.retailPrice : null;
    }
  }
  return sku.wooRetailPrice != null && sku.wooRetailPrice > 0
    ? sku.wooRetailPrice
    : null;
}

type Counted = Pick<
  Doc<"storefrontListings">,
  "active" | "inStock" | "brand" | "brandSlug"
>;

/** Moves the storefront counts, and the THS brand counts, from one listing state to the next. */
async function recount(
  ctx: MutationCtx,
  storefront: Doc<"storefronts">,
  before: Counted | null,
  after: Counted,
) {
  const wasActive = before?.active ?? false;
  const delta = {
    active: Number(after.active) - Number(wasActive),
    inStock:
      Number(after.active && after.inStock) -
      Number(wasActive && (before?.inStock ?? false)),
  };
  if (delta.active !== 0 || delta.inStock !== 0)
    await bumpStorefrontCounts(ctx, storefront._id, delta);
  if (storefront.slug !== "ths") return;
  const sameBrand = before?.brandSlug === after.brandSlug;
  if (before?.active && !(after.active && sameBrand))
    await bumpBrandCount(ctx, before.brandSlug, before.brand, -1);
  if (after.active && !(wasActive && sameBrand))
    await bumpBrandCount(ctx, after.brandSlug, after.brand, 1);
}

/** Writes one listing from the SKU as it is now, with `active` derived from the client and the price. */
async function putListing(
  ctx: MutationCtx,
  input: {
    storefront: Doc<"storefronts">;
    client: Doc<"clients"> | null;
    sku: Doc<"skus">;
    snapshot: ListingSnapshot;
    existing: Doc<"storefrontListings"> | null;
    retailPrice: number;
    manualRetailPrice: number | undefined;
    priceSource: PriceSource;
    offer?: OfferDecision | null;
    skipProductSync?: boolean;
  },
): Promise<Id<"storefrontListings">> {
  const { storefront, client, sku, existing, retailPrice } = input;
  const offer =
    input.offer !== undefined
      ? input.offer
      : client
        ? await loadClientOfferDecision(ctx, client, sku, input.snapshot)
        : null;
  const fields = {
    ...input.snapshot,
    retailPrice,
    manualRetailPrice: input.manualRetailPrice,
    priceSource: input.priceSource,
    active:
      storefront.status === "active" &&
      client !== null &&
      (offer?.offered ?? false) &&
      retailPrice > 0,
  };
  await recount(ctx, storefront, existing, fields);
  let listingId: Id<"storefrontListings">;
  if (existing) {
    const changed = Object.entries(fields).some(
      ([key, value]) => !sameValue(existing[key as keyof typeof fields], value),
    );
    if (changed) await ctx.db.patch(existing._id, fields);
    listingId = existing._id;
  } else {
    const listIndex = (await ctx.db.get(storefront._id))?.nextListIndex ?? 0;
    await ctx.db.patch(storefront._id, { nextListIndex: listIndex + 1 });
    listingId = await ctx.db.insert("storefrontListings", {
      storefrontId: storefront._id,
      skuId: sku._id,
      listIndex,
      ...fields,
    });
  }
  if (!input.skipProductSync && sku.productId) {
    await syncStorefrontProduct(ctx, storefront, sku.productId);
  }
  return listingId;
}

export type SyncListingsOptions = {
  storefronts?: Doc<"storefronts">[];
  clientsById?: Map<Id<"clients">, Doc<"clients">>;
  thsStorefrontId?: Id<"storefronts"> | null;
  skipProductSync?: boolean;
};

/**
 * Brings storefronts' listings of one SKU up to date. Returns the storefront IDs
 * where a listing was written or evaluated against an existing row.
 */
export async function syncListingsForSku(
  ctx: MutationCtx,
  skuId: Id<"skus">,
  options?: SyncListingsOptions,
): Promise<Id<"storefronts">[]> {
  const sku = await ctx.db.get(skuId);
  if (!sku) return [];
  const snapshot = await listingSnapshot(ctx, sku);
  const storefronts =
    options?.storefronts ?? (await ctx.db.query("storefronts").take(64));

  let listings: Doc<"storefrontListings">[] | undefined;
  let singleListing: Doc<"storefrontListings"> | null | undefined;
  if (storefronts.length === 1) {
    const only = storefronts[0]!;
    singleListing = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_sku", (q) =>
        q.eq("storefrontId", only._id).eq("skuId", skuId),
      )
      .unique();
  } else {
    listings = await ctx.db
      .query("storefrontListings")
      .withIndex("by_sku", (q) => q.eq("skuId", skuId))
      .take(64);
  }

  let thsStorefrontIdResolved = options !== undefined && "thsStorefrontId" in options;
  let thsStorefrontId: Id<"storefronts"> | null = options?.thsStorefrontId ?? null;
  let thsRetailLoaded = false;
  let thsRetailPrice: number | null = null;

  const getThsRetailPrice = async (): Promise<number | null> => {
    if (thsRetailLoaded) return thsRetailPrice;
    if (!thsStorefrontIdResolved) {
      const thsInList = storefronts.find((s) => s.slug === "ths");
      if (thsInList) {
        thsStorefrontId = thsInList._id;
      } else {
        const thsDoc = await ctx.db
          .query("storefronts")
          .withIndex("by_slug", (q) => q.eq("slug", "ths"))
          .unique();
        thsStorefrontId = thsDoc?._id ?? null;
      }
      thsStorefrontIdResolved = true;
    }
    thsRetailPrice = await loadThsRetailPriceForSku(
      ctx,
      sku,
      thsStorefrontId,
      listings,
    );
    thsRetailLoaded = true;
    return thsRetailPrice;
  };

  const touchedStorefronts: Id<"storefronts">[] = [];

  for (const storefront of storefronts) {
    const client = options?.clientsById
      ? (options.clientsById.get(storefront.clientId) ?? null)
      : await ctx.db.get(storefront.clientId);
    const existing =
      storefronts.length === 1
        ? (singleListing ?? null)
        : (listings?.find((listing) => listing.storefrontId === storefront._id) ??
          null);
    const offer = client
      ? await loadClientOfferDecision(ctx, client, sku, snapshot)
      : null;
    const offered =
      storefront.status === "active" && client !== null && (offer?.offered ?? false);
    if (!existing && !offered) continue;

    const rule = client?.pricingRule ?? { kind: "manual" as const };
    let manualOverride: number | undefined = existing?.manualRetailPrice;
    if (
      rule.kind === "manual" &&
      existing !== null &&
      manualOverride !== undefined &&
      existing.retailPrice !== manualOverride
    ) {
      manualOverride = undefined;
    }

    const needsThsRetail =
      manualOverride === undefined &&
      storefront.slug !== "ths" &&
      (rule.kind === "retail_discount" || rule.kind === "match_ths_retail");
    const resolved = resolveStorefrontPrice({
      pricingRule: rule,
      manualOverride,
      cost: sku.cost,
      thsRetailPrice: needsThsRetail ? await getThsRetailPrice() : null,
      fallbackPrice: existing?.retailPrice ?? sku.wooRetailPrice ?? 0,
    });

    await putListing(ctx, {
      storefront,
      client,
      sku,
      snapshot,
      existing,
      retailPrice: resolved.price,
      manualRetailPrice:
        resolved.source === "override" ? resolved.price : undefined,
      priceSource: resolved.source,
      offer,
      skipProductSync: options?.skipProductSync,
    });
    touchedStorefronts.push(storefront._id);
  }

  return touchedStorefronts;
}

/** Sets the retail price of a SKU's listing on one storefront, creating the listing if there is none. */
export async function writeListing(
  ctx: MutationCtx,
  args: {
    storefront: Doc<"storefronts">;
    sku: Doc<"skus">;
    retailPrice: number;
    clearManualRetailPrice?: boolean;
  },
) {
  const client = await ctx.db.get(args.storefront.clientId);
  const snapshot = await listingSnapshot(ctx, args.sku);
  const existing = await ctx.db
    .query("storefrontListings")
    .withIndex("by_storefront_sku", (q) =>
      q.eq("storefrontId", args.storefront._id).eq("skuId", args.sku._id),
    )
    .unique();
  const offer = client
    ? await loadClientOfferDecision(ctx, client, args.sku, snapshot)
    : null;

  if (args.clearManualRetailPrice) {
    const rule = client?.pricingRule ?? { kind: "manual" as const };
    let thsRetailPrice: number | null = null;
    if (
      args.storefront.slug !== "ths" &&
      (rule.kind === "retail_discount" || rule.kind === "match_ths_retail")
    ) {
      const thsDoc = await ctx.db
        .query("storefronts")
        .withIndex("by_slug", (q) => q.eq("slug", "ths"))
        .unique();
      thsRetailPrice = await loadThsRetailPriceForSku(
        ctx,
        args.sku,
        thsDoc?._id ?? null,
      );
    }
    const resolved = resolveStorefrontPrice({
      pricingRule: rule,
      manualOverride: undefined,
      cost: args.sku.cost,
      thsRetailPrice,
      fallbackPrice: args.retailPrice,
    });
    return await putListing(ctx, {
      storefront: args.storefront,
      client,
      sku: args.sku,
      snapshot,
      existing,
      retailPrice: resolved.price,
      manualRetailPrice: undefined,
      priceSource: resolved.source,
      offer,
    });
  }

  const resolved = resolveStorefrontPrice({
    pricingRule: client?.pricingRule,
    manualOverride: args.retailPrice,
  });
  return await putListing(ctx, {
    storefront: args.storefront,
    client,
    sku: args.sku,
    snapshot,
    existing,
    retailPrice: resolved.price,
    manualRetailPrice: resolved.price,
    priceSource: "override",
    offer,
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
