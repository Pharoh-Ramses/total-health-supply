import {
  packagingFromDescription,
  splitUnitSuffix,
  UNIT_SUFFIX_CODES,
  verifiedSellingUnit,
} from "../../catalog-packaging";
import { v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { advertisedRetailPrice, distributionClass, type DistributionClass } from "./domain";

export const listingCategoryValidator = v.object({
  slug: v.string(),
  title: v.string(),
});

export const catalogVariantValidator = v.object({
  skuId: v.id("skus"),
  sku: v.string(),
  slug: v.string(),
  label: v.string(),
  wooCommerceId: v.optional(v.number()),
  description: v.union(v.string(), v.null()),
  packaging: v.union(v.string(), v.null()),
  sellingUnit: v.optional(v.string()),
  imageUrl: v.union(v.string(), v.null()),
  retailPrice: v.number(),
  advertisedPrice: v.number(),
  onHand: v.number(),
  reserved: v.number(),
  available: v.number(),
  inStock: v.boolean(),
});

export type CatalogVariant = {
  skuId: Id<"skus">;
  sku: string;
  slug: string;
  label: string;
  wooCommerceId?: number;
  description: string | null;
  packaging: string | null;
  sellingUnit?: string;
  imageUrl: string | null;
  retailPrice: number;
  advertisedPrice: number;
  onHand: number;
  reserved: number;
  available: number;
  inStock: boolean;
};

export const catalogItemValidator = v.object({
  skuId: v.id("skus"),
  sku: v.string(),
  title: v.string(),
  slug: v.string(),
  description: v.union(v.string(), v.null()),
  packaging: v.optional(v.union(v.string(), v.null())),
  sellingUnit: v.optional(v.string()),
  brand: v.union(v.string(), v.null()),
  distributionClass,
  imageUrl: v.union(v.string(), v.null()),
  wholesalePrice: v.union(v.number(), v.null()),
  retailPrice: v.number(),
  advertisedPrice: v.number(),
  onHand: v.number(),
  reserved: v.number(),
  available: v.number(),
  inStock: v.boolean(),
  categories: v.array(listingCategoryValidator),
  productId: v.optional(v.id("products")),
  variantCount: v.optional(v.number()),
  minRetailPrice: v.optional(v.number()),
  maxRetailPrice: v.optional(v.number()),
  minAdvertisedPrice: v.optional(v.number()),
  maxAdvertisedPrice: v.optional(v.number()),
  selectedSkuId: v.optional(v.id("skus")),
  variants: v.optional(v.array(catalogVariantValidator)),
});

export type CatalogItem = {
  skuId: Id<"skus">;
  sku: string;
  title: string;
  slug: string;
  description: string | null;
  packaging?: string | null;
  sellingUnit?: string;
  brand: string | null;
  distributionClass: DistributionClass;
  imageUrl: string | null;
  wholesalePrice: number | null;
  retailPrice: number;
  advertisedPrice: number;
  onHand: number;
  reserved: number;
  available: number;
  inStock: boolean;
  categories: Array<{ slug: string; title: string }>;
  productId?: Id<"products">;
  variantCount?: number;
  minRetailPrice?: number;
  maxRetailPrice?: number;
  minAdvertisedPrice?: number;
  maxAdvertisedPrice?: number;
  selectedSkuId?: Id<"skus">;
  variants?: CatalogVariant[];
};

export type CatalogSort =
  | "title-asc"
  | "title-desc"
  | "price-asc"
  | "price-desc";

export type StockFilter = "instock" | "outofstock" | "onbackorder";

export const catalogSortValidator = v.union(
  v.literal("title-asc"),
  v.literal("title-desc"),
  v.literal("price-asc"),
  v.literal("price-desc"),
);

export const stockFilterValidator = v.union(
  v.literal("instock"),
  v.literal("outofstock"),
  v.literal("onbackorder"),
);

export const catalogPageValidator = v.object({
  products: v.array(catalogItemValidator),
  total: v.number(),
  totalPages: v.number(),
  page: v.number(),
  continueCursor: v.union(v.string(), v.null()),
  isDone: v.boolean(),
  paging: v.optional(v.union(v.literal("offset"), v.literal("cursor"))),
  prevCursor: v.optional(v.union(v.string(), v.null())),
});

const MAX_PAGE_SIZE = 48;
const MAX_SCAN = 4000;
const IN_MEMORY_FILTER_LIMIT = 1500;
const LIST_INDEX_GAP_LIMIT = 2000;
const SCAN_BATCH = 64;
const PROMO_LIMIT = 64;

type PromoInput = {
  enabled: boolean;
  type: "percent_off" | "amount_off" | "sale_price";
  percentOff?: number | null;
  amountOff?: number | null;
  skuId?: string | null;
  startsAt: number;
  endsAt?: number | null;
};

export function hasGroupedProducts(storefront: Doc<"storefronts">): boolean {
  return (storefront.activeProductCount ?? 0) > 0;
}

export async function getStorefrontBySlug(ctx: QueryCtx, slug: string) {
  return await ctx.db
    .query("storefronts")
    .withIndex("by_slug", (q) => q.eq("slug", slug.trim().toLowerCase()))
    .unique();
}

export async function getActivePublicStorefront(ctx: QueryCtx, slug: string) {
  const storefront = await getStorefrontBySlug(ctx, slug);
  if (!storefront || storefront.status !== "active") return null;
  const client = await ctx.db.get(storefront.clientId);
  if (!client || client.status !== "active") return null;
  return storefront;
}

export async function loadPromoInputs(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
): Promise<PromoInput[]> {
  const promotions = await ctx.db
    .query("promotions")
    .withIndex("by_storefront", (q) => q.eq("storefrontId", storefrontId))
    .take(PROMO_LIMIT);
  return promotions.map((promo) => ({
    enabled: promo.enabled,
    type: promo.type,
    percentOff: promo.percentOff,
    amountOff: promo.amountOff,
    skuId: promo.skuId ?? null,
    startsAt: promo.startsAt,
    endsAt: promo.endsAt,
  }));
}

export function listingToCatalogItem(
  listing: Doc<"storefrontListings">,
  promoInputs: PromoInput[],
  now: number,
  extras?: {
    description?: string | null;
    packaging?: string | null;
    wholesalePrice?: number | null;
  },
): CatalogItem {
  return {
    skuId: listing.skuId,
    sku: listing.sku,
    title: listing.title,
    slug: listing.slug,
    description: extras?.description ?? null,
    ...(extras?.packaging !== undefined ? { packaging: extras.packaging } : {}),
    brand: listing.brand ?? null,
    distributionClass: listing.distributionClass,
    imageUrl: listing.imageUrl ?? null,
    wholesalePrice: extras?.wholesalePrice ?? null,
    retailPrice: listing.retailPrice,
    advertisedPrice: advertisedRetailPrice(
      listing.retailPrice,
      promoInputs,
      listing.skuId,
      now,
    ),
    onHand: listing.onHand,
    reserved: listing.reserved,
    available: listing.available,
    inStock: listing.inStock,
    categories: listing.categories,
  };
}

export function storefrontProductToCatalogItem(
  sp: Doc<"storefrontProducts">,
  promoInputs: PromoInput[],
  now: number,
  extras?: {
    description?: string | null;
    packaging?: string | null;
    onHand?: number;
    reserved?: number;
    available?: number;
    inStock?: boolean;
    selectedSkuId?: Id<"skus">;
    variants?: CatalogVariant[];
    minRetailPrice?: number;
    maxRetailPrice?: number;
    minAdvertisedPrice?: number;
    maxAdvertisedPrice?: number;
  },
): CatalogItem {
  const promoSkuId = sp.variantCount <= 1 ? sp.defaultSkuId : "";
  const minRetailPrice = extras?.minRetailPrice ?? sp.minRetailPrice;
  const maxRetailPrice = extras?.maxRetailPrice ?? sp.maxRetailPrice;
  const rawMinAdvertised =
    extras?.minAdvertisedPrice ??
    advertisedRetailPrice(minRetailPrice, promoInputs, promoSkuId, now);
  const rawMaxAdvertised =
    extras?.maxAdvertisedPrice ??
    advertisedRetailPrice(maxRetailPrice, promoInputs, promoSkuId, now);
  const minAdvertisedPrice = Math.min(rawMinAdvertised, rawMaxAdvertised);
  const maxAdvertisedPrice = Math.max(rawMinAdvertised, rawMaxAdvertised);
  const inStock = extras?.inStock ?? sp.inStock;

  return {
    skuId: sp.defaultSkuId,
    sku: sp.defaultSku,
    title: sp.title,
    slug: sp.slug,
    description: extras?.description ?? null,
    packaging:
      extras?.packaging !== undefined
        ? extras.packaging
        : (sp.defaultPackaging ?? null),
    brand: sp.brand ?? null,
    distributionClass: sp.distributionClass,
    imageUrl: sp.imageUrl ?? null,
    wholesalePrice: null,
    retailPrice: minRetailPrice,
    advertisedPrice: minAdvertisedPrice,
    onHand: extras?.onHand ?? (inStock ? 1 : 0),
    reserved: extras?.reserved ?? 0,
    available: extras?.available ?? (inStock ? 1 : 0),
    inStock,
    categories: sp.categories,
    productId: sp.productId,
    variantCount: sp.variantCount,
    minRetailPrice,
    maxRetailPrice,
    minAdvertisedPrice,
    maxAdvertisedPrice,
    ...(extras?.selectedSkuId !== undefined
      ? { selectedSkuId: extras.selectedSkuId }
      : {}),
    ...(extras?.variants !== undefined ? { variants: extras.variants } : {}),
  };
}

export async function wholesaleForListing(
  ctx: QueryCtx,
  clientId: Id<"clients">,
  skuId: Id<"skus">,
) {
  return await ctx.db
    .query("wholesalePrices")
    .withIndex("by_client_sku", (q) =>
      q.eq("clientId", clientId).eq("skuId", skuId),
    )
    .unique();
}

async function hydrateListings(
  ctx: QueryCtx,
  listings: Doc<"storefrontListings">[],
  storefront: Doc<"storefronts">,
  now: number,
  includeWholesale: boolean,
): Promise<CatalogItem[]> {
  const promoInputs = await loadPromoInputs(ctx, storefront._id);
  const rows: CatalogItem[] = [];
  for (const listing of listings) {
    const sku = await ctx.db.get(listing.skuId);
    const wholesale = includeWholesale
      ? await wholesaleForListing(ctx, storefront.clientId, listing.skuId)
      : null;
    rows.push({
      ...listingToCatalogItem(listing, promoInputs, now, {
        wholesalePrice: wholesale?.unitPrice ?? null,
      }),
      packaging: packagingFromDescription(sku?.description ?? null),
    });
  }
  return rows;
}

function listingMatchesFilters(
  listing: Doc<"storefrontListings">,
  filters: {
    brandSlug?: string;
    stock?: StockFilter | null;
    categorySlug?: string;
  },
) {
  if (!listing.active) return false;
  if (filters.brandSlug && listing.brandSlug !== filters.brandSlug)
    return false;
  if (filters.stock === "instock" && !listing.inStock) return false;
  if (filters.stock === "outofstock" && listing.inStock) return false;
  if (filters.stock === "onbackorder") return false;
  if (
    filters.categorySlug &&
    !listing.categories.some(
      (category) => category.slug === filters.categorySlug,
    )
  ) {
    return false;
  }
  return true;
}

function productMatchesFilters(
  sp: Doc<"storefrontProducts">,
  filters: {
    brandSlug?: string;
    stock?: StockFilter | null;
    categorySlug?: string;
  },
) {
  if (!sp.active) return false;
  if (filters.brandSlug && sp.brandSlug !== filters.brandSlug) return false;
  if (filters.stock === "instock" && !sp.inStock) return false;
  if (filters.stock === "outofstock" && sp.inStock) return false;
  if (filters.stock === "onbackorder") return false;
  if (
    filters.categorySlug &&
    !sp.categories.some((category) => category.slug === filters.categorySlug)
  ) {
    return false;
  }
  return true;
}

type ProductFilters = {
  brandSlug?: string;
  stock?: StockFilter | null;
  categorySlug?: string;
};

function compareProductTitles(
  a: Doc<"storefrontProducts">,
  b: Doc<"storefrontProducts">,
) {
  return (
    a.title.localeCompare(b.title, "en", { numeric: true, sensitivity: "base" }) ||
    a.listIndex - b.listIndex
  );
}

function compareProducts(sort: CatalogSort, displayPrice: PriceOf) {
  return (a: Doc<"storefrontProducts">, b: Doc<"storefrontProducts">) => {
    switch (sort) {
      case "title-desc":
        return compareProductTitles(b, a);
      case "price-asc":
        return (
          displayPrice(a, "minRetailPrice") - displayPrice(b, "minRetailPrice") ||
          compareProductTitles(a, b)
        );
      case "price-desc":
        return (
          displayPrice(b, "maxRetailPrice") - displayPrice(a, "maxRetailPrice") ||
          compareProductTitles(a, b)
        );
      default:
        return compareProductTitles(a, b);
    }
  };
}

async function loadBrandProductSet(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  brandSlug: string,
) {
  const rows = await ctx.db
    .query("storefrontProducts")
    .withIndex("by_storefront_brand_list_index", (q) =>
      q.eq("storefrontId", storefrontId).eq("brandSlug", brandSlug),
    )
    .take(IN_MEMORY_FILTER_LIMIT + 1);
  return rows.length > IN_MEMORY_FILTER_LIMIT ? null : rows;
}

async function loadCategoryProductSet(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  categoryId: Id<"categories">,
) {
  const memberships = await ctx.db
    .query("productCategories")
    .withIndex("by_category_id_and_list_index", (q) =>
      q.eq("categoryId", categoryId),
    )
    .take(IN_MEMORY_FILTER_LIMIT + 1);
  if (memberships.length > IN_MEMORY_FILTER_LIMIT) return null;
  const rows = await Promise.all(
    memberships.map((membership) =>
      ctx.db
        .query("storefrontProducts")
        .withIndex("by_storefront_product", (q) =>
          q
            .eq("storefrontId", storefrontId)
            .eq("productId", membership.productId),
        )
        .unique(),
    ),
  );
  const unique = new Map<Id<"storefrontProducts">, Doc<"storefrontProducts">>();
  for (const row of rows) {
    if (row) unique.set(row._id, row);
  }
  return [...unique.values()];
}

async function loadFilteredProductSet(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  category: Doc<"categories"> | null,
  filters: ProductFilters,
) {
  let rows: Doc<"storefrontProducts">[] | null = null;
  if (filters.brandSlug) {
    rows = await loadBrandProductSet(ctx, storefrontId, filters.brandSlug);
  }
  if (rows === null && category) {
    rows = await loadCategoryProductSet(ctx, storefrontId, category._id);
  }
  if (rows === null) return null;
  return rows.filter((sp) => productMatchesFilters(sp, filters));
}

async function listIndexGaps(ctx: QueryCtx, storefront: Doc<"storefronts">) {
  const gapCount =
    (storefront.nextProductListIndex ?? 0) -
    (storefront.activeProductCount ?? 0);
  if (gapCount <= 0) return [];
  if (gapCount > LIST_INDEX_GAP_LIMIT) return null;
  const inactive = await ctx.db
    .query("storefrontProducts")
    .withIndex("by_storefront_active_list_index", (q) =>
      q.eq("storefrontId", storefront._id).eq("active", false),
    )
    .take(gapCount + 1);
  if (inactive.length !== gapCount) return null;
  return inactive.map((sp) => sp.listIndex).sort((a, b) => a - b);
}

export function nthActiveListIndex(
  rank: number,
  gaps: number[],
  order: "asc" | "desc",
  nextListIndex: number,
) {
  if (order === "asc") {
    let index = rank;
    for (const gap of gaps) {
      if (gap > index) break;
      index += 1;
    }
    return index;
  }
  let index = nextListIndex - 1 - rank;
  for (let i = gaps.length - 1; i >= 0; i -= 1) {
    if (gaps[i]! < index) break;
    index -= 1;
  }
  return index;
}

type PriceKey = { price: number; retail: number; createdAt: number };
type PriceCursor = { direction: "after" | "before"; key: PriceKey };
type RetailSeek = { retail: number; createdAt: number };

export function encodePriceCursor(cursor: PriceCursor) {
  const { price, retail, createdAt } = cursor.key;
  return `p~${cursor.direction === "after" ? "a" : "b"}~${price}~${retail}~${createdAt}`;
}

const CURSOR_NUMBER = "(-?[\\d.]+(?:e[-+]?\\d+)?)";
const PRICE_CURSOR = new RegExp(
  `^p~([ab])~${CURSOR_NUMBER}(?:~${CURSOR_NUMBER})?~${CURSOR_NUMBER}$`,
  "i",
);

export function decodePriceCursor(raw: string | null | undefined): PriceCursor | null {
  const match = raw?.match(PRICE_CURSOR);
  if (!match) return null;
  const price = Number(match[2]);
  const retail = match[3] === undefined ? price : Number(match[3]);
  const createdAt = Number(match[4]);
  if (![price, retail, createdAt].every(Number.isFinite)) return null;
  return {
    direction: match[1] === "a" ? "after" : "before",
    key: { price, retail, createdAt },
  };
}

async function priceBatch(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  field: "minRetailPrice" | "maxRetailPrice",
  order: "asc" | "desc",
  from: RetailSeek | null,
  size: number,
) {
  const index =
    field === "minRetailPrice"
      ? "by_storefront_active_min_price"
      : "by_storefront_active_max_price";
  if (!from) {
    return await ctx.db
      .query("storefrontProducts")
      .withIndex(index, (q) => q.eq("storefrontId", storefrontId).eq("active", true))
      .order(order)
      .take(size);
  }
  const ties = await ctx.db
    .query("storefrontProducts")
    .withIndex(index, (q) => {
      const tied = q
        .eq("storefrontId", storefrontId)
        .eq("active", true)
        .eq(field, from.retail);
      return order === "asc"
        ? tied.gt("_creationTime", from.createdAt)
        : tied.lt("_creationTime", from.createdAt);
    })
    .order(order)
    .take(size);
  if (ties.length >= size) return ties;
  const rest = await ctx.db
    .query("storefrontProducts")
    .withIndex(index, (q) => {
      const base = q.eq("storefrontId", storefrontId).eq("active", true);
      return order === "asc" ? base.gt(field, from.retail) : base.lt(field, from.retail);
    })
    .order(order)
    .take(size - ties.length);
  return [...ties, ...rest];
}

type PriceField = "minRetailPrice" | "maxRetailPrice";
type PriceOf = (sp: Doc<"storefrontProducts">, field: PriceField) => number;

function isActivePromo(promo: PromoInput, now: number) {
  return (
    promo.enabled &&
    promo.startsAt <= now &&
    (promo.endsAt == null || promo.endsAt >= now)
  );
}

function promoSkuIdOf(sp: Doc<"storefrontProducts">) {
  return sp.variantCount <= 1 ? sp.defaultSkuId : "";
}

export function displayPriceOf(promoInputs: PromoInput[], now: number): PriceOf {
  const active = promoInputs.filter((promo) => isActivePromo(promo, now));
  if (active.length === 0) return (sp, field) => sp[field];
  return (sp, field) =>
    advertisedRetailPrice(sp[field], active, promoSkuIdOf(sp), now);
}

export function retailBoundForDisplay(
  storewide: PromoInput[],
  now: number,
  display: number,
  order: "asc" | "desc",
) {
  const advertised = (retail: number) =>
    advertisedRetailPrice(retail, storewide, "", now);
  let low = 0;
  let high = Math.max(1, display);
  while (advertised(high) < display && high < 1e9) high *= 2;
  if (order === "asc") {
    if (advertised(low) >= display) return low;
    for (let step = 0; step < 64; step += 1) {
      const mid = (low + high) / 2;
      if (advertised(mid) >= display) high = mid;
      else low = mid;
    }
    return Math.max(0, high - 1e-6);
  }
  if (advertised(low) > display) return -1;
  while (advertised(high) <= display && high < 1e9) high *= 2;
  for (let step = 0; step < 64; step += 1) {
    const mid = (low + high) / 2;
    if (advertised(mid) <= display) low = mid;
    else high = mid;
  }
  return low + 1e-6;
}

async function promotedProducts(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  skuPromos: PromoInput[],
) {
  const skuIds = [
    ...new Set(skuPromos.map((promo) => promo.skuId).filter((id): id is string => !!id)),
  ];
  const rows = await Promise.all(
    skuIds.map(async (skuId) => {
      const listing = await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", storefrontId).eq("skuId", skuId as Id<"skus">),
        )
        .first();
      const productId =
        listing?.productId ?? (await ctx.db.get(skuId as Id<"skus">))?.productId;
      if (!productId) return null;
      const sp = await ctx.db
        .query("storefrontProducts")
        .withIndex("by_storefront_product", (q) =>
          q.eq("storefrontId", storefrontId).eq("productId", productId),
        )
        .unique();
      return sp && sp.active && promoSkuIdOf(sp) === skuId ? sp : null;
    }),
  );
  const unique = new Map<Id<"storefrontProducts">, Doc<"storefrontProducts">>();
  for (const sp of rows) if (sp) unique.set(sp._id, sp);
  return [...unique.values()];
}

function keyBefore(a: PriceKey, b: PriceKey, order: "asc" | "desc") {
  const sign = order === "asc" ? 1 : -1;
  const diff =
    a.price - b.price || a.retail - b.retail || a.createdAt - b.createdAt;
  return sign * diff < 0;
}

async function priceKeysetPage(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  sort: "price-asc" | "price-desc",
  pageSize: number,
  rawCursor: string | null | undefined,
  filters: ProductFilters | null,
  promoInputs: PromoInput[],
  now: number,
) {
  const field: PriceField = sort === "price-asc" ? "minRetailPrice" : "maxRetailPrice";
  const forward = sort === "price-asc" ? "asc" : "desc";
  const cursor = decodePriceCursor(rawCursor);
  const goingBack = cursor?.direction === "before";
  const order = goingBack ? (forward === "asc" ? "desc" : "asc") : forward;

  const active = promoInputs.filter((promo) => isActivePromo(promo, now));
  const storewide = active.filter((promo) => !promo.skuId);
  const displayPrice = displayPriceOf(active, now);
  const keyOf = (sp: Doc<"storefrontProducts">): PriceKey => ({
    price: displayPrice(sp, field),
    retail: sp[field],
    createdAt: sp._creationTime,
  });
  const storewidePrice = (retail: number) =>
    storewide.length === 0 ? retail : advertisedRetailPrice(retail, storewide, "", now);
  const matchesFilters = (sp: Doc<"storefrontProducts">) =>
    !filters || productMatchesFilters(sp, filters);
  const from = cursor?.key ?? null;
  const beyond = (key: PriceKey) => !from || keyBefore(from, key, order);

  const promoted = await promotedProducts(
    ctx,
    storefrontId,
    active.filter((promo) => promo.skuId),
  );
  const promotedIds = new Set(promoted.map((sp) => sp._id));
  const promotedQueue = promoted
    .filter(matchesFilters)
    .map((sp) => ({ sp, key: keyOf(sp) }))
    .filter((entry) => beyond(entry.key))
    .sort((a, b) => (keyBefore(a.key, b.key, order) ? -1 : 1));

  let seek: RetailSeek | null = null;
  if (from) {
    seek =
      storewidePrice(from.retail) === from.price
        ? { retail: from.retail, createdAt: from.createdAt }
        : {
            retail: retailBoundForDisplay(storewide, now, from.price, order),
            createdAt: order === "asc" ? 0 : Number.MAX_SAFE_INTEGER,
          };
  }

  const buffer: Array<{ sp: Doc<"storefrontProducts">; key: PriceKey }> = [];
  let reads = 0;
  let retailDone = false;
  let lastScanned: PriceKey | null = null;
  const capped = () => !retailDone && reads >= MAX_SCAN;

  async function peekRetail() {
    while (buffer.length === 0 && !retailDone && reads < MAX_SCAN) {
      const batch = await priceBatch(ctx, storefrontId, field, order, seek, SCAN_BATCH);
      reads += batch.length;
      if (batch.length < SCAN_BATCH) retailDone = true;
      const last = batch[batch.length - 1];
      if (last) seek = { retail: last[field], createdAt: last._creationTime };
      for (const sp of batch) {
        if (promotedIds.has(sp._id)) continue;
        const key = keyOf(sp);
        lastScanned = key;
        if (!beyond(key) || !matchesFilters(sp)) continue;
        buffer.push({ sp, key });
      }
    }
    return buffer[0] ?? null;
  }

  const emitted: Array<{ sp: Doc<"storefrontProducts">; key: PriceKey }> = [];
  let promotedIndex = 0;
  while (emitted.length <= pageSize) {
    const retail = await peekRetail();
    const promo = promotedQueue[promotedIndex] ?? null;
    if (!retail) {
      if (!promo) break;
      if (capped() && (!lastScanned || keyBefore(lastScanned, promo.key, order))) break;
      emitted.push(promo);
      promotedIndex += 1;
      continue;
    }
    if (promo && keyBefore(promo.key, retail.key, order)) {
      emitted.push(promo);
      promotedIndex += 1;
    } else {
      emitted.push(buffer.shift()!);
    }
  }

  const more = emitted.length > pageSize || capped();
  const page = emitted.slice(0, pageSize);
  const resumeKey =
    emitted.length > pageSize
      ? page[page.length - 1]!.key
      : (lastScanned ?? page[page.length - 1]?.key ?? null);
  const rows = page.map((entry) => entry.sp);

  if (goingBack) {
    page.reverse();
    rows.reverse();
    const first = page[0];
    const last = page[page.length - 1];
    return {
      rows,
      continueCursor: last
        ? encodePriceCursor({ direction: "after", key: last.key })
        : cursor
          ? encodePriceCursor({ direction: "after", key: cursor.key })
          : null,
      prevCursor:
        more && first
          ? encodePriceCursor({ direction: "before", key: first.key })
          : more && resumeKey
            ? encodePriceCursor({ direction: "before", key: resumeKey })
            : null,
    };
  }

  const first = page[0];
  return {
    rows,
    continueCursor:
      more && resumeKey
        ? encodePriceCursor({ direction: "after", key: resumeKey })
        : null,
    prevCursor: cursor
      ? encodePriceCursor({
          direction: "before",
          key: first ? first.key : cursor.key,
        })
      : null,
  };
}

type IndexKey = { listIndex: number; createdAt: number | null };
type IndexCursor = { direction: "after" | "before"; key: IndexKey };

export function encodeIndexCursor(cursor: IndexCursor) {
  const { listIndex, createdAt } = cursor.key;
  return `i~${cursor.direction === "after" ? "a" : "b"}~${listIndex}${createdAt === null ? "" : `~${createdAt}`}`;
}

export function decodeIndexCursor(raw: string | null | undefined): IndexCursor | null {
  const match = raw?.match(/^i~([ab])~(\d+)(?:~([\d.]+(?:e[-+]?\d+)?))?$/i);
  if (!match) return null;
  const createdAt = match[3] === undefined ? null : Number(match[3]);
  if (createdAt !== null && !Number.isFinite(createdAt)) return null;
  return {
    direction: match[1] === "a" ? "after" : "before",
    key: { listIndex: Number(match[2]), createdAt },
  };
}

async function membershipBatch(
  ctx: QueryCtx,
  categoryId: Id<"categories">,
  order: "asc" | "desc",
  from: IndexKey | null,
  size: number,
) {
  if (!from) {
    return await ctx.db
      .query("productCategories")
      .withIndex("by_category_id_and_list_index", (q) => q.eq("categoryId", categoryId))
      .order(order)
      .take(size);
  }
  const createdAt = from.createdAt;
  const ties =
    createdAt === null
      ? []
      : await ctx.db
          .query("productCategories")
          .withIndex("by_category_id_and_list_index", (q) => {
            const tied = q.eq("categoryId", categoryId).eq("listIndex", from.listIndex);
            return order === "asc"
              ? tied.gt("_creationTime", createdAt)
              : tied.lt("_creationTime", createdAt);
          })
          .order(order)
          .take(size);
  if (ties.length >= size) return ties;
  const rest = await ctx.db
    .query("productCategories")
    .withIndex("by_category_id_and_list_index", (q) => {
      const base = q.eq("categoryId", categoryId);
      return order === "asc"
        ? base.gt("listIndex", from.listIndex)
        : base.lt("listIndex", from.listIndex);
    })
    .order(order)
    .take(size - ties.length);
  return [...ties, ...rest];
}

async function categoryKeysetPage(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  categoryId: Id<"categories">,
  order: "asc" | "desc",
  pageSize: number,
  rawCursor: string | null | undefined,
  filters: ProductFilters,
) {
  const cursor = decodeIndexCursor(rawCursor);
  const goingBack = cursor?.direction === "before";
  const scanOrder = goingBack ? (order === "asc" ? "desc" : "asc") : order;
  let position: IndexKey | null = cursor?.key ?? null;
  let reads = 0;
  let done = false;
  const matches: Array<{ sp: Doc<"storefrontProducts">; key: IndexKey }> = [];

  while (matches.length <= pageSize && reads < MAX_SCAN && !done) {
    const memberships = await membershipBatch(
      ctx,
      categoryId,
      scanOrder,
      position,
      SCAN_BATCH,
    );
    reads += memberships.length;
    if (memberships.length < SCAN_BATCH) done = true;
    const products = await Promise.all(
      memberships.map((membership) =>
        ctx.db
          .query("storefrontProducts")
          .withIndex("by_storefront_product", (q) =>
            q.eq("storefrontId", storefrontId).eq("productId", membership.productId),
          )
          .unique(),
      ),
    );
    for (const [index, membership] of memberships.entries()) {
      const key = { listIndex: membership.listIndex, createdAt: membership._creationTime };
      position = key;
      const sp = products[index];
      if (!sp || !productMatchesFilters(sp, filters)) continue;
      matches.push({ sp, key });
      if (matches.length > pageSize) break;
    }
  }

  const more = matches.length > pageSize || (!done && reads >= MAX_SCAN);
  const page = matches.slice(0, pageSize);
  const resume = matches.length > pageSize ? page[page.length - 1]!.key : position;

  if (goingBack) {
    page.reverse();
    const first = page[0];
    const last = page[page.length - 1];
    return {
      rows: page.map((entry) => entry.sp),
      continueCursor: last
        ? encodeIndexCursor({ direction: "after", key: last.key })
        : cursor
          ? encodeIndexCursor({ direction: "after", key: cursor.key })
          : null,
      prevCursor:
        more && first
          ? encodeIndexCursor({ direction: "before", key: first.key })
          : more && resume
            ? encodeIndexCursor({ direction: "before", key: resume })
            : null,
    };
  }

  const first = page[0];
  return {
    rows: page.map((entry) => entry.sp),
    continueCursor:
      more && resume ? encodeIndexCursor({ direction: "after", key: resume }) : null,
    prevCursor: cursor
      ? encodeIndexCursor({ direction: "before", key: first ? first.key : cursor.key })
      : null,
  };
}

export async function sellingUnitWithSiblings(
  ctx: QueryCtx,
  input: Parameters<typeof verifiedSellingUnit>[0] & { sku: string },
) {
  const direct = verifiedSellingUnit(input);
  if (direct) return direct;
  const suffix = splitUnitSuffix(input.sku);
  if (!suffix || suffix.code === "EA") return null;
  const candidates = UNIT_SUFFIX_CODES.filter((code) => code !== suffix.code);
  const siblings = await Promise.all(
    candidates.map((code) =>
      ctx.db
        .query("skus")
        .withIndex("by_sku", (q) =>
          q.eq("sku", `${suffix.base}${suffix.separator}${code}`),
        )
        .first(),
    ),
  );
  const siblingSuffixes = candidates.filter(
    (_, index) => siblings[index]?.status === "active",
  );
  if (siblingSuffixes.length === 0) return null;
  return verifiedSellingUnit({ ...input, siblingSuffixes });
}

export async function loadCatalogPage(
  ctx: QueryCtx,
  args: {
    storefrontSlug: string;
    now: number;
    page: number;
    pageSize: number;
    sort: CatalogSort;
    categorySlug?: string;
    brandSlug?: string;
    stock?: StockFilter | null;
    cursor?: string | null;
    includeWholesale?: boolean;
  },
): Promise<{
  products: CatalogItem[];
  total: number;
  totalPages: number;
  page: number;
  continueCursor: string | null;
  isDone: boolean;
  paging?: "offset" | "cursor";
  prevCursor?: string | null;
}> {
  const empty = {
    products: [] as CatalogItem[],
    total: 0,
    totalPages: 1,
    page: 1,
    continueCursor: null as string | null,
    isDone: true,
  };

  const includeWholesale = args.includeWholesale ?? false;
  const storefront = includeWholesale
    ? await getStorefrontBySlug(ctx, args.storefrontSlug)
    : await getActivePublicStorefront(ctx, args.storefrontSlug);
  if (!storefront) return empty;

  const pageSize = Math.min(Math.max(args.pageSize, 1), MAX_PAGE_SIZE);
  const page = Math.max(1, args.page);
  const skip = (page - 1) * pageSize;

  const category = args.categorySlug
    ? await ctx.db
        .query("categories")
        .withIndex("by_slug", (q) => q.eq("slug", args.categorySlug!))
        .unique()
    : null;
  if (args.categorySlug && !category) return empty;

  const brand = args.brandSlug
    ? await ctx.db
        .query("brands")
        .withIndex("by_slug", (q) => q.eq("slug", args.brandSlug!))
        .unique()
    : null;
  const fallbackBrandFacet =
    args.brandSlug && !brand
      ? await ctx.db
          .query("storefrontFacets")
          .withIndex("by_storefront_kind_slug", (q) =>
            q
              .eq("storefrontId", storefront._id)
              .eq("kind", "brand")
              .eq("slug", args.brandSlug!),
          )
          .unique()
      : null;
  if (args.brandSlug && !brand && !fallbackBrandFacet) return empty;

  const filters = {
    brandSlug: args.brandSlug,
    stock: args.stock,
    categorySlug: args.categorySlug,
  };

  const isPriceSort = args.sort === "price-asc" || args.sort === "price-desc";
  const extraFilters =
    Boolean(args.categorySlug) ||
    Boolean(args.brandSlug) ||
    Boolean(args.stock);

  if (!includeWholesale && hasGroupedProducts(storefront)) {
    const [sfCategoryFacet, sfBrandFacet] = await Promise.all([
      args.categorySlug
        ? ctx.db
            .query("storefrontFacets")
            .withIndex("by_storefront_kind_slug", (q) =>
              q
                .eq("storefrontId", storefront._id)
                .eq("kind", "category")
                .eq("slug", args.categorySlug!),
            )
            .unique()
        : Promise.resolve(null),
      args.brandSlug
        ? brand
          ? ctx.db
              .query("storefrontFacets")
              .withIndex("by_storefront_kind_slug", (q) =>
                q
                  .eq("storefrontId", storefront._id)
                  .eq("kind", "brand")
                  .eq("slug", args.brandSlug!),
              )
              .unique()
          : Promise.resolve(fallbackBrandFacet)
        : Promise.resolve(null),
    ]);
    const total = estimateProductTotal(
      storefront,
      category,
      brand,
      args.stock,
      sfCategoryFacet,
      sfBrandFacet,
    );
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const promoInputs = await loadPromoInputs(ctx, storefront._id);
    const toItems = (rows: Doc<"storefrontProducts">[]) =>
      Promise.all(
        rows.map(async (sp) => {
          const item = storefrontProductToCatalogItem(sp, promoInputs, args.now);
          if (sp.variantCount > 1) return item;
          const sku = await ctx.db.get(sp.defaultSkuId);
          const description = sku?.description ?? null;
          const sellingUnit = await sellingUnitWithSiblings(ctx, {
            sku: sp.defaultSku,
            packaging: sp.defaultPackaging ?? packagingFromDescription(description),
            description,
            title: sp.title,
            slug: sp.slug,
          });
          return sellingUnit ? { ...item, sellingUnit } : item;
        }),
      );

    if (category || args.brandSlug) {
      const matched = await loadFilteredProductSet(
        ctx,
        storefront._id,
        category,
        filters,
      );
      if (matched) {
        matched.sort(compareProducts(args.sort, displayPriceOf(promoInputs, args.now)));
        const exactTotal = matched.length;
        const rows = matched.slice(skip, skip + pageSize);
        return {
          products: await toItems(rows),
          total: exactTotal,
          totalPages: Math.max(1, Math.ceil(exactTotal / pageSize)),
          page,
          continueCursor: null,
          isDone: skip + rows.length >= exactTotal,
          paging: "offset" as const,
          prevCursor: null,
        };
      }
    }

    if (args.sort === "price-asc" || args.sort === "price-desc") {
      const result = await priceKeysetPage(
        ctx,
        storefront._id,
        args.sort,
        pageSize,
        args.cursor,
        extraFilters ? filters : null,
        promoInputs,
        args.now,
      );
      return {
        products: await toItems(result.rows),
        total,
        totalPages,
        page,
        continueCursor: result.continueCursor,
        isDone: result.continueCursor === null,
        paging: "cursor" as const,
        prevCursor: result.prevCursor,
      };
    }

    let groupedRows: Doc<"storefrontProducts">[] = [];
    let isDone = true;
    const titleOrder = args.sort === "title-desc" ? "desc" : "asc";

    if (category && !args.brandSlug) {
      const result = await categoryKeysetPage(
        ctx,
        storefront._id,
        category._id,
        titleOrder,
        pageSize,
        args.cursor,
        filters,
      );
      return {
        products: await toItems(result.rows),
        total,
        totalPages,
        page,
        continueCursor: result.continueCursor,
        isDone: result.continueCursor === null,
        paging: "cursor" as const,
        prevCursor: result.prevCursor,
      };
    }

    if (!extraFilters) {
      groupedRows = await productsByListIndex(
        ctx,
        storefront,
        skip,
        pageSize,
        titleOrder,
      );
      isDone = skip + groupedRows.length >= (storefront.activeProductCount ?? 0);
    } else if (args.brandSlug) {
      groupedRows = await scanProductBrandPage(
        ctx,
        storefront._id,
        args.brandSlug,
        skip,
        pageSize,
        filters,
      );
      isDone = groupedRows.length < pageSize;
    } else {
      groupedRows = await scanProductStockPage(
        ctx,
        storefront._id,
        args.stock === "instock",
        skip,
        pageSize,
      );
      isDone = groupedRows.length < pageSize;
    }

    return {
      products: await toItems(groupedRows),
      total,
      totalPages,
      page,
      continueCursor: null,
      isDone,
      paging: "offset" as const,
      prevCursor: null,
    };
  }

  const total = estimateTotal(storefront, category, brand, args.stock);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  let listings: Doc<"storefrontListings">[] = [];
  let continueCursor: string | null = null;
  let isDone = true;

  if (isPriceSort) {
    const result = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_and_active_and_retail_price", (q) =>
        q.eq("storefrontId", storefront._id).eq("active", true),
      )
      .order(args.sort === "price-desc" ? "desc" : "asc")
      .paginate({
        numItems: extraFilters
          ? Math.min(pageSize * 4, MAX_PAGE_SIZE * 4)
          : pageSize,
        cursor: args.cursor ?? null,
      });
    listings = result.page
      .filter((listing) => listingMatchesFilters(listing, filters))
      .slice(0, pageSize);
    continueCursor = result.isDone ? null : result.continueCursor;
    isDone = result.isDone;
  } else if (category && !args.brandSlug && !args.stock) {
    listings = await listingsForCategoryPage(
      ctx,
      storefront._id,
      category._id,
      skip,
      pageSize,
    );
    isDone = skip + listings.length >= category.productCount;
  } else if (!extraFilters) {
    listings = await listingsByListIndex(
      ctx,
      storefront,
      skip,
      pageSize,
      args.sort === "title-desc" ? "desc" : "asc",
    );
    isDone = skip + listings.length >= (storefront.activeListingCount ?? 0);
  } else if (category) {
    listings = await scanCategoryPage(
      ctx,
      storefront._id,
      category._id,
      skip,
      pageSize,
      filters,
    );
    isDone = listings.length < pageSize;
  } else if (args.brandSlug) {
    listings = await scanBrandPage(
      ctx,
      storefront._id,
      args.brandSlug,
      skip,
      pageSize,
      filters,
    );
    isDone = listings.length < pageSize;
  } else {
    listings = await scanStockPage(
      ctx,
      storefront._id,
      args.stock === "instock",
      skip,
      pageSize,
    );
    isDone = listings.length < pageSize;
  }

  const products = await hydrateListings(
    ctx,
    listings,
    storefront,
    args.now,
    includeWholesale,
  );

  return {
    products,
    total,
    totalPages,
    page,
    continueCursor,
    isDone,
  };
}

function estimateProductTotal(
  storefront: Doc<"storefronts">,
  category: Doc<"categories"> | null,
  brand: Doc<"brands"> | null,
  stock?: StockFilter | null,
  sfCategoryFacet: Doc<"storefrontFacets"> | null = null,
  sfBrandFacet: Doc<"storefrontFacets"> | null = null,
): number {
  const hasBrand = brand !== null || sfBrandFacet !== null;
  const categoryCount = sfCategoryFacet
    ? sfCategoryFacet.productCount
    : storefront.slug === "ths"
      ? (category?.groupedProductCount ?? 0)
      : 0;
  const brandCount = sfBrandFacet
    ? sfBrandFacet.productCount
    : storefront.slug === "ths"
      ? (brand?.groupedProductCount ?? 0)
      : 0;
  if (category && !hasBrand && !stock) return categoryCount;
  if (hasBrand && !category && !stock) return brandCount;
  if (stock === "instock" && !category && !hasBrand) {
    return storefront.inStockProductCount ?? 0;
  }
  if (stock === "outofstock" && !category && !hasBrand) {
    return Math.max(
      0,
      (storefront.activeProductCount ?? 0) -
        (storefront.inStockProductCount ?? 0),
    );
  }
  if (stock === "onbackorder") return 0;
  if (category) return categoryCount;
  if (hasBrand) return brandCount;
  return storefront.activeProductCount ?? 0;
}

function estimateTotal(
  storefront: Doc<"storefronts">,
  category: Doc<"categories"> | null,
  brand: Doc<"brands"> | null,
  stock?: StockFilter | null,
): number {
  if (category && !brand && !stock) return category.productCount;
  if (brand && !category && !stock) return brand.productCount;
  if (stock === "instock" && !category && !brand) {
    return storefront.inStockListingCount ?? 0;
  }
  if (stock === "outofstock" && !category && !brand) {
    return Math.max(
      0,
      (storefront.activeListingCount ?? 0) -
        (storefront.inStockListingCount ?? 0),
    );
  }
  if (stock === "onbackorder") return 0;
  if (category) return category.productCount;
  if (brand) return brand.productCount;
  return storefront.activeListingCount ?? 0;
}

async function listingsByListIndex(
  ctx: QueryCtx,
  storefront: Doc<"storefronts">,
  skip: number,
  pageSize: number,
  order: "asc" | "desc",
) {
  if (order === "asc") {
    return await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_and_active_and_list_index", (q) =>
        q
          .eq("storefrontId", storefront._id)
          .eq("active", true)
          .gte("listIndex", skip),
      )
      .take(pageSize);
  }

  const lastIndex = (storefront.nextListIndex ?? 0) - 1 - skip;
  if (lastIndex < 0) return [];
  return await ctx.db
    .query("storefrontListings")
    .withIndex("by_storefront_and_active_and_list_index", (q) =>
      q
        .eq("storefrontId", storefront._id)
        .eq("active", true)
        .lte("listIndex", lastIndex),
    )
    .order("desc")
    .take(pageSize);
}

async function listingsForCategoryPage(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  categoryId: Id<"categories">,
  skip: number,
  pageSize: number,
) {
  const memberships = await ctx.db
    .query("skuCategories")
    .withIndex("by_category_id_and_list_index", (q) =>
      q.eq("categoryId", categoryId).gte("listIndex", skip),
    )
    .take(pageSize);
  return await listingsForMemberships(ctx, storefrontId, memberships);
}

async function listingsForMemberships(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  memberships: Doc<"skuCategories">[],
) {
  const listings: Doc<"storefrontListings">[] = [];
  for (const membership of memberships) {
    const listing = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_sku", (q) =>
        q.eq("storefrontId", storefrontId).eq("skuId", membership.skuId),
      )
      .unique();
    if (listing?.active) listings.push(listing);
  }
  return listings;
}

async function scanCategoryPage(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  categoryId: Id<"categories">,
  skip: number,
  pageSize: number,
  filters: {
    brandSlug?: string;
    stock?: StockFilter | null;
    categorySlug?: string;
  },
) {
  const collected: Doc<"storefrontListings">[] = [];
  let skipped = 0;
  let reads = 0;
  let cursor = 0;

  while (collected.length < pageSize && reads < MAX_SCAN) {
    const memberships = await ctx.db
      .query("skuCategories")
      .withIndex("by_category_id_and_list_index", (q) =>
        q.eq("categoryId", categoryId).gte("listIndex", cursor),
      )
      .take(SCAN_BATCH);
    if (memberships.length === 0) break;
    reads += memberships.length;
    const last = memberships[memberships.length - 1];
    cursor = (last?.listIndex ?? cursor) + 1;

    const listings = await listingsForMemberships(
      ctx,
      storefrontId,
      memberships,
    );
    for (const listing of listings) {
      if (!listingMatchesFilters(listing, filters)) continue;
      if (skipped < skip) {
        skipped += 1;
        continue;
      }
      collected.push(listing);
      if (collected.length >= pageSize) break;
    }
    if (memberships.length < SCAN_BATCH) break;
  }

  return collected;
}

async function scanBrandPage(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  brandSlug: string,
  skip: number,
  pageSize: number,
  filters: {
    brandSlug?: string;
    stock?: StockFilter | null;
    categorySlug?: string;
  },
) {
  const collected: Doc<"storefrontListings">[] = [];
  let skipped = 0;
  let reads = 0;
  let cursor = 0;

  while (collected.length < pageSize && reads < MAX_SCAN) {
    const batch = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_and_brand_slug_and_list_index", (q) =>
        q
          .eq("storefrontId", storefrontId)
          .eq("brandSlug", brandSlug)
          .gte("listIndex", cursor),
      )
      .take(SCAN_BATCH);
    if (batch.length === 0) break;
    reads += batch.length;
    const last = batch[batch.length - 1];
    cursor = (last?.listIndex ?? cursor) + 1;
    for (const listing of batch) {
      if (!listingMatchesFilters(listing, filters)) continue;
      if (skipped < skip) {
        skipped += 1;
        continue;
      }
      collected.push(listing);
      if (collected.length >= pageSize) break;
    }
    if (batch.length < SCAN_BATCH) break;
  }

  return collected;
}

async function scanStockPage(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  inStock: boolean,
  skip: number,
  pageSize: number,
) {
  const collected: Doc<"storefrontListings">[] = [];
  let skipped = 0;
  let reads = 0;
  let cursor = 0;

  while (collected.length < pageSize && reads < MAX_SCAN) {
    const batch = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_and_active_and_in_stock_and_list_index", (q) =>
        q
          .eq("storefrontId", storefrontId)
          .eq("active", true)
          .eq("inStock", inStock)
          .gte("listIndex", cursor),
      )
      .take(SCAN_BATCH);
    if (batch.length === 0) break;
    reads += batch.length;
    const last = batch[batch.length - 1];
    cursor = (last?.listIndex ?? cursor) + 1;
    for (const listing of batch) {
      if (skipped < skip) {
        skipped += 1;
        continue;
      }
      collected.push(listing);
      if (collected.length >= pageSize) break;
    }
    if (batch.length < SCAN_BATCH) break;
  }

  return collected;
}

async function productsByListIndex(
  ctx: QueryCtx,
  storefront: Doc<"storefronts">,
  skip: number,
  pageSize: number,
  order: "asc" | "desc",
) {
  const gaps = await listIndexGaps(ctx, storefront);
  const nextListIndex = storefront.nextProductListIndex ?? 0;

  if (gaps !== null && gaps.length > 0) {
    if (skip >= (storefront.activeProductCount ?? 0)) return [];
    const start = nthActiveListIndex(skip, gaps, order, nextListIndex);
    return await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_active_list_index", (q) => {
        const active = q.eq("storefrontId", storefront._id).eq("active", true);
        return order === "asc"
          ? active.gte("listIndex", start)
          : active.lte("listIndex", start);
      })
      .order(order)
      .take(pageSize);
  }

  if (gaps !== null) {
    if (order === "asc") {
      return await ctx.db
        .query("storefrontProducts")
        .withIndex("by_storefront_active_list_index", (q) =>
          q
            .eq("storefrontId", storefront._id)
            .eq("active", true)
            .gte("listIndex", skip),
        )
        .take(pageSize);
    }

    const lastIndex = (storefront.nextProductListIndex ?? 0) - 1 - skip;
    if (lastIndex < 0) return [];
    return await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_active_list_index", (q) =>
        q
          .eq("storefrontId", storefront._id)
          .eq("active", true)
          .lte("listIndex", lastIndex),
      )
      .order("desc")
      .take(pageSize);
  }

  const collected: Doc<"storefrontProducts">[] = [];
  let skipped = 0;
  let reads = 0;

  if (order === "asc") {
    let cursor = 0;
    while (collected.length < pageSize && reads < MAX_SCAN) {
      const batch = await ctx.db
        .query("storefrontProducts")
        .withIndex("by_storefront_active_list_index", (q) =>
          q
            .eq("storefrontId", storefront._id)
            .eq("active", true)
            .gte("listIndex", cursor),
        )
        .take(SCAN_BATCH);
      if (batch.length === 0) break;
      reads += batch.length;
      cursor = batch[batch.length - 1]!.listIndex + 1;
      for (const sp of batch) {
        if (skipped < skip) {
          skipped += 1;
          continue;
        }
        collected.push(sp);
        if (collected.length >= pageSize) break;
      }
      if (batch.length < SCAN_BATCH) break;
    }
    return collected;
  }

  let cursor = (storefront.nextProductListIndex ?? 0) - 1;
  while (collected.length < pageSize && reads < MAX_SCAN && cursor >= 0) {
    const batch = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_active_list_index", (q) =>
        q
          .eq("storefrontId", storefront._id)
          .eq("active", true)
          .lte("listIndex", cursor),
      )
      .order("desc")
      .take(SCAN_BATCH);
    if (batch.length === 0) break;
    reads += batch.length;
    cursor = batch[batch.length - 1]!.listIndex - 1;
    for (const sp of batch) {
      if (skipped < skip) {
        skipped += 1;
        continue;
      }
      collected.push(sp);
      if (collected.length >= pageSize) break;
    }
    if (batch.length < SCAN_BATCH) break;
  }
  return collected;
}

async function scanProductBrandPage(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  brandSlug: string,
  skip: number,
  pageSize: number,
  filters: {
    brandSlug?: string;
    stock?: StockFilter | null;
    categorySlug?: string;
  },
) {
  const collected: Doc<"storefrontProducts">[] = [];
  let skipped = 0;
  let reads = 0;
  let cursor = 0;

  while (collected.length < pageSize && reads < MAX_SCAN) {
    const batch = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_brand_list_index", (q) =>
        q
          .eq("storefrontId", storefrontId)
          .eq("brandSlug", brandSlug)
          .gte("listIndex", cursor),
      )
      .take(SCAN_BATCH);
    if (batch.length === 0) break;
    reads += batch.length;
    const last = batch[batch.length - 1];
    cursor = (last?.listIndex ?? cursor) + 1;
    for (const sp of batch) {
      if (!productMatchesFilters(sp, filters)) continue;
      if (skipped < skip) {
        skipped += 1;
        continue;
      }
      collected.push(sp);
      if (collected.length >= pageSize) break;
    }
    if (batch.length < SCAN_BATCH) break;
  }

  return collected;
}

async function scanProductStockPage(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  inStock: boolean,
  skip: number,
  pageSize: number,
) {
  const collected: Doc<"storefrontProducts">[] = [];
  let skipped = 0;
  let reads = 0;
  let cursor = 0;

  while (collected.length < pageSize && reads < MAX_SCAN) {
    const batch = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_active_in_stock_list_index", (q) =>
        q
          .eq("storefrontId", storefrontId)
          .eq("active", true)
          .eq("inStock", inStock)
          .gte("listIndex", cursor),
      )
      .take(SCAN_BATCH);
    if (batch.length === 0) break;
    reads += batch.length;
    const last = batch[batch.length - 1];
    cursor = (last?.listIndex ?? cursor) + 1;
    for (const sp of batch) {
      if (skipped < skip) {
        skipped += 1;
        continue;
      }
      collected.push(sp);
      if (collected.length >= pageSize) break;
    }
    if (batch.length < SCAN_BATCH) break;
  }

  return collected;
}

async function hydrateStorefrontProductDetail(
  ctx: QueryCtx,
  storefront: Doc<"storefronts">,
  sp: Doc<"storefrontProducts">,
  now: number,
  selectedSkuId?: Id<"skus">,
): Promise<CatalogItem | null> {
  const [product, rawListings, promoInputs] = await Promise.all([
    ctx.db.get(sp.productId),
    ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_product", (q) =>
        q.eq("storefrontId", storefront._id).eq("productId", sp.productId),
      )
      .take(1024),
    loadPromoInputs(ctx, storefront._id),
  ]);

  const activeListings = rawListings.filter((listing) => listing.active);
  if (activeListings.length === 0) return null;

  const variants: CatalogVariant[] = await Promise.all(
    activeListings.map(async (listing) => {
      const skuDoc = await ctx.db.get(listing.skuId);
      const description = skuDoc?.description ?? null;
      const packaging = packagingFromDescription(description);
      const label =
        listing.variantLabel?.trim() ||
        skuDoc?.variantLabel?.trim() ||
        listing.sku;
      const sellingUnit = await sellingUnitWithSiblings(ctx, {
        sku: listing.sku,
        packaging,
        description,
        title: sp.title,
        slug: listing.slug,
        optionLabel: label,
      });
      return {
        skuId: listing.skuId,
        sku: listing.sku,
        slug: listing.slug,
        label,
        ...(skuDoc?.wooCommerceId !== undefined
          ? { wooCommerceId: skuDoc.wooCommerceId }
          : {}),
        description,
        packaging,
        ...(sellingUnit ? { sellingUnit } : {}),
        imageUrl: listing.imageUrl ?? null,
        retailPrice: listing.retailPrice,
        advertisedPrice: advertisedRetailPrice(
          listing.retailPrice,
          promoInputs,
          listing.skuId,
          now,
        ),
        onHand: listing.onHand,
        reserved: listing.reserved,
        available: listing.available,
        inStock: listing.inStock,
      };
    }),
  );

  variants.sort((a, b) => {
    const byLabel = a.label.localeCompare(b.label, undefined, { numeric: true });
    if (byLabel !== 0) return byLabel;
    if (a.retailPrice !== b.retailPrice) return a.retailPrice - b.retailPrice;
    return a.sku.localeCompare(b.sku);
  });

  const minRetailPrice = Math.min(...variants.map((v) => v.retailPrice));
  const maxRetailPrice = Math.max(...variants.map((v) => v.retailPrice));
  const minAdvertisedPrice = Math.min(
    ...variants.map((v) => v.advertisedPrice),
  );
  const maxAdvertisedPrice = Math.max(
    ...variants.map((v) => v.advertisedPrice),
  );
  const onHand = variants.reduce((sum, v) => sum + v.onHand, 0);
  const reserved = variants.reduce((sum, v) => sum + v.reserved, 0);
  const available = variants.reduce((sum, v) => sum + v.available, 0);
  const defaultVariant =
    variants.find((v) => v.skuId === sp.defaultSkuId) ?? variants[0]!;
  const description =
    variants.length === 1
      ? (variants[0]!.description ?? product?.description ?? null)
      : (product?.description ?? defaultVariant.description ?? null);
  const packaging =
    variants.length === 1
      ? (variants[0]!.packaging ?? sp.defaultPackaging ?? null)
      : (sp.defaultPackaging ?? defaultVariant.packaging ?? null);

  return storefrontProductToCatalogItem(sp, promoInputs, now, {
    description,
    packaging,
    onHand,
    reserved,
    available,
    inStock: variants.some((v) => v.inStock),
    minRetailPrice,
    maxRetailPrice,
    minAdvertisedPrice,
    maxAdvertisedPrice,
    selectedSkuId,
    variants,
  });
}

export async function loadListingBySlug(
  ctx: QueryCtx,
  storefrontSlug: string,
  slug: string,
  now: number,
): Promise<CatalogItem | null> {
  const storefront = await getActivePublicStorefront(ctx, storefrontSlug);
  if (!storefront) return null;

  const sp = await ctx.db
    .query("storefrontProducts")
    .withIndex("by_storefront_slug", (q) =>
      q.eq("storefrontId", storefront._id).eq("slug", slug),
    )
    .first();
  if (sp?.active) {
    const detail = await hydrateStorefrontProductDetail(
      ctx,
      storefront,
      sp,
      now,
      undefined,
    );
    if (detail) return detail;
  }

  const listing = await ctx.db
    .query("storefrontListings")
    .withIndex("by_storefront_and_slug", (q) =>
      q.eq("storefrontId", storefront._id).eq("slug", slug),
    )
    .unique();
  if (!listing?.active) return null;

  if (listing.productId) {
    const parentSp = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_product", (q) =>
        q
          .eq("storefrontId", storefront._id)
          .eq("productId", listing.productId!),
      )
      .unique();
    if (parentSp?.active) {
      const detail = await hydrateStorefrontProductDetail(
        ctx,
        storefront,
        parentSp,
        now,
        listing.skuId,
      );
      if (detail) return detail;
    }
  }

  const [sku, promoInputs] = await Promise.all([
    ctx.db.get(listing.skuId),
    loadPromoInputs(ctx, storefront._id),
  ]);

  return listingToCatalogItem(listing, promoInputs, now, {
    description: sku?.description ?? null,
    packaging: packagingFromDescription(sku?.description ?? null),
  });
}

export async function loadListingsByIds(
  ctx: QueryCtx,
  storefrontSlug: string,
  skuIds: string[],
  now: number,
): Promise<CatalogItem[]> {
  const storefront = await getActivePublicStorefront(ctx, storefrontSlug);
  if (!storefront) return [];

  const promoInputs = await loadPromoInputs(ctx, storefront._id);
  const rows: CatalogItem[] = [];

  for (const raw of skuIds.slice(0, 50)) {
    const normalized = ctx.db.normalizeId("skus", raw);
    const sku = normalized
      ? await ctx.db.get(normalized)
      : await ctx.db
          .query("skus")
          .withIndex("by_sku", (q) => q.eq("sku", raw))
          .unique();
    if (!sku) continue;

    const listing = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_sku", (q) =>
        q.eq("storefrontId", storefront._id).eq("skuId", sku._id),
      )
      .unique();
    if (!listing?.active) continue;

    const description = sku.description ?? null;
    const packaging = packagingFromDescription(description);
    const sellingUnit = await sellingUnitWithSiblings(ctx, {
      sku: listing.sku,
      title: listing.title,
      slug: listing.slug,
      optionLabel: listing.variantLabel,
      packaging,
      description,
    });
    const item = listingToCatalogItem(listing, promoInputs, now, { description, packaging });
    rows.push(sellingUnit ? { ...item, sellingUnit } : item);
  }

  return rows;
}

async function findExactSkuStorefrontProduct(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  needle: string,
): Promise<Doc<"storefrontProducts"> | null> {
  const upper = needle.toUpperCase();
  const candidates = upper === needle ? [needle] : [needle, upper];
  for (const candidate of candidates) {
    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", candidate))
      .first();
    if (!sku) continue;
    const listing = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_sku", (q) =>
        q.eq("storefrontId", storefrontId).eq("skuId", sku._id),
      )
      .unique();
    if (!listing?.active || !listing.productId) continue;
    const sp = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_product", (q) =>
        q
          .eq("storefrontId", storefrontId)
          .eq("productId", listing.productId!),
      )
      .unique();
    if (sp?.active) return sp;
  }
  return null;
}

export async function searchListings(
  ctx: QueryCtx,
  storefrontSlug: string,
  query: string,
  limit: number,
  now: number,
): Promise<CatalogItem[]> {
  const needle = query.trim();
  if (needle.length < 2) return [];

  const storefront = await getActivePublicStorefront(ctx, storefrontSlug);
  if (!storefront) return [];

  const take = Math.min(Math.max(limit, 1), MAX_PAGE_SIZE);

  if (hasGroupedProducts(storefront)) {
    const [matches, exactSp, promoInputs] = await Promise.all([
      ctx.db
        .query("storefrontProducts")
        .withSearchIndex("search_products", (q) =>
          q
            .search("searchText", needle)
            .eq("storefrontId", storefront._id)
            .eq("active", true),
        )
        .take(take),
      findExactSkuStorefrontProduct(ctx, storefront._id, needle),
      loadPromoInputs(ctx, storefront._id),
    ]);
    const rows =
      exactSp && !matches.some((row) => row.productId === exactSp.productId)
        ? [exactSp, ...matches].slice(0, take)
        : matches;
    return rows.map((sp) =>
      storefrontProductToCatalogItem(sp, promoInputs, now),
    );
  }

  const listings = await ctx.db
    .query("storefrontListings")
    .withSearchIndex("search_listings", (q) =>
      q
        .search("searchText", needle)
        .eq("storefrontId", storefront._id)
        .eq("active", true),
    )
    .take(take);

  return await hydrateListings(ctx, listings, storefront, now, false);
}

export async function searchListingsPage(
  ctx: QueryCtx,
  args: {
    storefrontSlug: string;
    query: string;
    cursor: string | null;
    now: number;
  },
) {
  const needle = args.query.trim();
  const storefront = await getActivePublicStorefront(ctx, args.storefrontSlug);
  if (!storefront || needle.length < 2) {
    return { products: [], isDone: true, continueCursor: "" };
  }

  if (hasGroupedProducts(storefront)) {
    const [page, exactSp, promoInputs] = await Promise.all([
      ctx.db
        .query("storefrontProducts")
        .withSearchIndex("search_products", (q) =>
          q
            .search("searchText", needle)
            .eq("storefrontId", storefront._id)
            .eq("active", true),
        )
        .paginate({ numItems: 48, cursor: args.cursor }),
      findExactSkuStorefrontProduct(ctx, storefront._id, needle),
      loadPromoInputs(ctx, storefront._id),
    ]);

    let rows = page.page;
    if (args.cursor === null) {
      if (exactSp && !rows.some((row) => row.productId === exactSp.productId)) {
        rows = [exactSp, ...rows];
      }
    } else if (exactSp) {
      rows = rows.filter((row) => row.productId !== exactSp.productId);
    }

    return {
      products: rows.map((sp) =>
        storefrontProductToCatalogItem(sp, promoInputs, args.now),
      ),
      isDone: page.isDone,
      continueCursor: page.continueCursor,
    };
  }

  const page = await ctx.db
    .query("storefrontListings")
    .withSearchIndex("search_listings", (q) =>
      q
        .search("searchText", needle)
        .eq("storefrontId", storefront._id)
        .eq("active", true),
    )
    .paginate({ numItems: 48, cursor: args.cursor });
  return {
    products: await hydrateListings(
      ctx,
      page.page,
      storefront,
      args.now,
      false,
    ),
    isDone: page.isDone,
    continueCursor: page.continueCursor,
  };
}

type FacetItem = { slug: string; title: string; productCount: number };

function countFacets(
  rows: Doc<"storefrontProducts">[],
  keyOf: (sp: Doc<"storefrontProducts">) => Array<{ slug: string; title: string }>,
  selectedSlug: string | undefined,
  titles: Map<string, string>,
): FacetItem[] {
  const counts = new Map<string, FacetItem>();
  for (const sp of rows) {
    for (const facet of keyOf(sp)) {
      const current = counts.get(facet.slug);
      if (current) current.productCount += 1;
      else
        counts.set(facet.slug, {
          slug: facet.slug,
          title: titles.get(facet.slug) ?? facet.title,
          productCount: 1,
        });
    }
  }
  if (selectedSlug && !counts.has(selectedSlug)) {
    counts.set(selectedSlug, {
      slug: selectedSlug,
      title: titles.get(selectedSlug) ?? selectedSlug,
      productCount: 0,
    });
  }
  return [...counts.values()].sort((a, b) => a.title.localeCompare(b.title));
}

async function scopeFacets(
  ctx: QueryCtx,
  storefront: Doc<"storefronts">,
  facets: { categories: FacetItem[]; brands: FacetItem[] },
  scope: { categorySlug?: string; brandSlug?: string },
) {
  let { categories, brands } = facets;
  const scoped = { categories: !scope.brandSlug, brands: !scope.categorySlug };
  if (scope.brandSlug) {
    const rows = await loadBrandProductSet(ctx, storefront._id, scope.brandSlug);
    if (rows) {
      scoped.categories = true;
      categories = countFacets(
        rows.filter((sp) => sp.active),
        (sp) => sp.categories,
        scope.categorySlug,
        new Map(facets.categories.map((item) => [item.slug, item.title])),
      );
    }
  }
  if (scope.categorySlug) {
    const category = await ctx.db
      .query("categories")
      .withIndex("by_slug", (q) => q.eq("slug", scope.categorySlug!))
      .unique();
    const rows = category
      ? await loadCategoryProductSet(ctx, storefront._id, category._id)
      : null;
    if (rows) {
      scoped.brands = true;
      brands = countFacets(
        rows.filter((sp) => sp.active && sp.brandSlug),
        (sp) => [{ slug: sp.brandSlug, title: sp.brand ?? sp.brandSlug }],
        scope.brandSlug,
        new Map(facets.brands.map((item) => [item.slug, item.title])),
      );
    }
  }
  return { categories, brands, scoped };
}

export async function loadFacets(
  ctx: QueryCtx,
  storefrontSlug?: string,
  scope: { categorySlug?: string; brandSlug?: string } = {},
) {
  let useListings = false;
  if (storefrontSlug !== undefined) {
    const storefront = await getActivePublicStorefront(ctx, storefrontSlug);
    if (!storefront) {
      return { categories: [], brands: [] };
    }
    const [brandFacets, categoryFacets] = await Promise.all([
      ctx.db
        .query("storefrontFacets")
        .withIndex("by_storefront_kind", (q) =>
          q.eq("storefrontId", storefront._id).eq("kind", "brand"),
        )
        .take(256),
      ctx.db
        .query("storefrontFacets")
        .withIndex("by_storefront_kind", (q) =>
          q.eq("storefrontId", storefront._id).eq("kind", "category"),
        )
        .take(256),
    ]);

    useListings = !hasGroupedProducts(storefront);
    if (!useListings && (brandFacets.length > 0 || categoryFacets.length > 0)) {
      const facets = {
        categories: categoryFacets
          .filter((facet) => facet.productCount > 0)
          .map((facet) => ({
            slug: facet.slug,
            title: facet.title,
            productCount: facet.productCount,
          }))
          .sort((a, b) => a.title.localeCompare(b.title)),
        brands: brandFacets
          .filter((facet) => facet.productCount > 0)
          .map((facet) => ({
            slug: facet.slug,
            title: facet.title,
            productCount: facet.productCount,
          }))
          .sort((a, b) => a.title.localeCompare(b.title)),
      };
      return scope.categorySlug || scope.brandSlug
        ? await scopeFacets(ctx, storefront, facets, scope)
        : facets;
    }

    if (
      (storefront.activeProductCount ?? 0) === 0 &&
      (storefront.activeListingCount ?? 0) === 0
    ) {
      return { categories: [], brands: [] };
    }
    if (storefront.slug !== "ths") {
      return { categories: [], brands: [] };
    }
  }

  const [roots, brands] = await Promise.all([
    ctx.db
      .query("categories")
      .withIndex("by_is_root", (q) => q.eq("isRoot", true))
      .take(128),
    ctx.db.query("brands").take(128),
  ]);

  const useGroupedCategories = !useListings && roots.some(
    (category) => category.groupedProductCount !== undefined,
  );
  const useGroupedBrands = !useListings && brands.some(
    (brand) => brand.groupedProductCount !== undefined,
  );

  return {
    categories: roots
      .map((category) => ({
        slug: category.slug,
        title: category.title,
        productCount: useGroupedCategories
          ? (category.groupedProductCount ?? 0)
          : category.productCount,
      }))
      .filter((category) => category.productCount > 0)
      .sort((a, b) => a.title.localeCompare(b.title)),
    brands: brands
      .map((brand) => ({
        slug: brand.slug,
        title: brand.title,
        productCount: useGroupedBrands
          ? (brand.groupedProductCount ?? 0)
          : brand.productCount,
      }))
      .filter((brand) => brand.productCount > 0)
      .sort((a, b) => a.title.localeCompare(b.title)),
  };
}

export async function loadFeaturedListings(
  ctx: QueryCtx,
  storefrontSlug: string,
  limit: number,
  now: number,
): Promise<CatalogItem[]> {
  const storefront = await getActivePublicStorefront(ctx, storefrontSlug);
  if (!storefront) return [];
  const take = Math.min(Math.max(limit, 1), 24);

  if (hasGroupedProducts(storefront)) {
    const [inStock, promoInputs] = await Promise.all([
      ctx.db
        .query("storefrontProducts")
        .withIndex("by_storefront_active_in_stock_list_index", (q) =>
          q
            .eq("storefrontId", storefront._id)
            .eq("active", true)
            .eq("inStock", true),
        )
        .take(take),
      loadPromoInputs(ctx, storefront._id),
    ]);

    const rows =
      inStock.length > 0
        ? inStock
        : await ctx.db
            .query("storefrontProducts")
            .withIndex("by_storefront_active_list_index", (q) =>
              q.eq("storefrontId", storefront._id).eq("active", true),
            )
            .take(take);

    return rows.map((sp) =>
      storefrontProductToCatalogItem(sp, promoInputs, now),
    );
  }

  const inStock = await ctx.db
    .query("storefrontListings")
    .withIndex("by_storefront_and_active_and_in_stock_and_list_index", (q) =>
      q
        .eq("storefrontId", storefront._id)
        .eq("active", true)
        .eq("inStock", true),
    )
    .take(take);

  const listings =
    inStock.length > 0
      ? inStock
      : await ctx.db
          .query("storefrontListings")
          .withIndex("by_storefront_and_active_and_list_index", (q) =>
            q.eq("storefrontId", storefront._id).eq("active", true),
          )
          .take(take);

  return await hydrateListings(ctx, listings, storefront, now, false);
}

export async function loadSitemapListings(
  ctx: QueryCtx,
  storefrontSlug: string,
  pageIndex: number,
  pageSize: number,
) {
  const storefront = await getActivePublicStorefront(ctx, storefrontSlug);
  if (!storefront) return [];
  const size = Math.min(Math.max(pageSize, 1), 4000);
  const start = Math.max(0, pageIndex) * size;

  if (hasGroupedProducts(storefront)) {
    const products = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_active_list_index", (q) =>
        q
          .eq("storefrontId", storefront._id)
          .eq("active", true)
          .gte("listIndex", start),
      )
      .take(size);
    return products.map((product) => ({ slug: product.slug }));
  }

  const listings = await ctx.db
    .query("storefrontListings")
    .withIndex("by_storefront_and_active_and_list_index", (q) =>
      q
        .eq("storefrontId", storefront._id)
        .eq("active", true)
        .gte("listIndex", start),
    )
    .take(size);
  return listings.map((listing) => ({ slug: listing.slug }));
}

export async function loadCatalogStats(ctx: QueryCtx, storefrontSlug: string) {
  const storefront = await getActivePublicStorefront(ctx, storefrontSlug);
  if (!storefront) {
    return { listingCount: 0, inStockCount: 0, brandCount: 0 };
  }
  const brandFacets = await ctx.db
    .query("storefrontFacets")
    .withIndex("by_storefront_kind", (q) =>
      q.eq("storefrontId", storefront._id).eq("kind", "brand"),
    )
    .take(256);

  if (hasGroupedProducts(storefront)) {
    const activeCount = storefront.activeProductCount ?? 0;
    let brandCount: number;
    if (brandFacets.length > 0) {
      brandCount = brandFacets.filter((facet) => facet.productCount > 0).length;
    } else if (activeCount === 0 || storefront.slug !== "ths") {
      brandCount = 0;
    } else {
      const brands = await ctx.db.query("brands").take(128);
      brandCount = brands.filter(
        (brand) => (brand.groupedProductCount ?? 0) > 0,
      ).length;
    }
    return {
      listingCount: activeCount,
      inStockCount: storefront.inStockProductCount ?? 0,
      brandCount,
    };
  }

  const activeListings = storefront.activeListingCount ?? 0;
  let brandCount: number;
  if (activeListings === 0 || storefront.slug !== "ths") {
    brandCount = 0;
  } else {
    const brands = await ctx.db.query("brands").take(128);
    brandCount = brands.filter((brand) => brand.productCount > 0).length;
  }
  return {
    listingCount: activeListings,
    inStockCount: storefront.inStockListingCount ?? 0,
    brandCount,
  };
}
