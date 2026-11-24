import { packagingFromDescription } from "../../catalog-packaging";
import { v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { advertisedRetailPrice } from "./domain";
import { distributionClass } from "../schema";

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
  brand: string | null;
  distributionClass: "otc" | "provider_only" | "unclassified";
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
});

const MAX_PAGE_SIZE = 48;
const MAX_SCAN = 4000;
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
  return (storefront.nextProductListIndex ?? 0) > 0;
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

    let groupedRows: Doc<"storefrontProducts">[] = [];
    let continueCursor: string | null = null;
    let isDone = true;

    if (isPriceSort) {
      const result =
        args.sort === "price-desc"
          ? await ctx.db
              .query("storefrontProducts")
              .withIndex("by_storefront_active_max_price", (q) =>
                q.eq("storefrontId", storefront._id).eq("active", true),
              )
              .order("desc")
              .paginate({
                numItems: extraFilters
                  ? Math.min(pageSize * 4, MAX_PAGE_SIZE * 4)
                  : pageSize,
                cursor: args.cursor ?? null,
              })
          : await ctx.db
              .query("storefrontProducts")
              .withIndex("by_storefront_active_min_price", (q) =>
                q.eq("storefrontId", storefront._id).eq("active", true),
              )
              .order("asc")
              .paginate({
                numItems: extraFilters
                  ? Math.min(pageSize * 4, MAX_PAGE_SIZE * 4)
                  : pageSize,
                cursor: args.cursor ?? null,
              });
      groupedRows = result.page
        .filter((sp) => productMatchesFilters(sp, filters))
        .slice(0, pageSize);
      continueCursor = result.isDone ? null : result.continueCursor;
      isDone = result.isDone;
    } else if (category && !args.brandSlug && !args.stock) {
      const sparseCategory =
        storefront.slug !== "ths" ||
        (sfCategoryFacet !== null &&
          sfCategoryFacet.productCount < (category.groupedProductCount ?? 0));
      groupedRows = sparseCategory
        ? await scanProductCategoryPage(
            ctx,
            storefront._id,
            category._id,
            skip,
            pageSize,
            filters,
          )
        : await productsForCategoryPage(
            ctx,
            storefront._id,
            category._id,
            skip,
            pageSize,
          );
      const catTotal =
        sfCategoryFacet?.productCount ??
        (storefront.slug === "ths" ? (category.groupedProductCount ?? 0) : 0);
      isDone = skip + groupedRows.length >= catTotal;
    } else if (!extraFilters) {
      groupedRows = await productsByListIndex(
        ctx,
        storefront,
        skip,
        pageSize,
        args.sort === "title-desc" ? "desc" : "asc",
      );
      isDone = skip + groupedRows.length >= (storefront.activeProductCount ?? 0);
    } else if (category) {
      groupedRows = await scanProductCategoryPage(
        ctx,
        storefront._id,
        category._id,
        skip,
        pageSize,
        filters,
      );
      isDone = groupedRows.length < pageSize;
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

    const promoInputs = await loadPromoInputs(ctx, storefront._id);
    const products = groupedRows.map((sp) =>
      storefrontProductToCatalogItem(sp, promoInputs, args.now),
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
  const sparse =
    (storefront.nextProductListIndex ?? 0) >
    (storefront.activeProductCount ?? 0);

  if (!sparse) {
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

async function productsForMemberships(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  memberships: Doc<"productCategories">[],
) {
  const products: Doc<"storefrontProducts">[] = [];
  for (const membership of memberships) {
    const sp = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_product", (q) =>
        q
          .eq("storefrontId", storefrontId)
          .eq("productId", membership.productId),
      )
      .unique();
    if (sp?.active) products.push(sp);
  }
  return products;
}

async function productsForCategoryPage(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  categoryId: Id<"categories">,
  skip: number,
  pageSize: number,
) {
  const collected: Doc<"storefrontProducts">[] = [];
  let reads = 0;
  let cursor = skip;

  while (collected.length < pageSize && reads < MAX_SCAN) {
    const batchSize = Math.min(SCAN_BATCH, pageSize - collected.length + 8);
    const memberships = await ctx.db
      .query("productCategories")
      .withIndex("by_category_id_and_list_index", (q) =>
        q.eq("categoryId", categoryId).gte("listIndex", cursor),
      )
      .take(batchSize);
    if (memberships.length === 0) break;
    reads += memberships.length;
    const last = memberships[memberships.length - 1];
    cursor = (last?.listIndex ?? cursor) + 1;

    const products = await productsForMemberships(
      ctx,
      storefrontId,
      memberships,
    );
    for (const sp of products) {
      collected.push(sp);
      if (collected.length >= pageSize) break;
    }
    if (memberships.length < batchSize) break;
  }

  return collected;
}

async function scanProductCategoryPage(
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
  const collected: Doc<"storefrontProducts">[] = [];
  let skipped = 0;
  let reads = 0;
  let cursor = 0;

  while (collected.length < pageSize && reads < MAX_SCAN) {
    const memberships = await ctx.db
      .query("productCategories")
      .withIndex("by_category_id_and_list_index", (q) =>
        q.eq("categoryId", categoryId).gte("listIndex", cursor),
      )
      .take(SCAN_BATCH);
    if (memberships.length === 0) break;
    reads += memberships.length;
    const last = memberships[memberships.length - 1];
    cursor = (last?.listIndex ?? cursor) + 1;

    const products = await productsForMemberships(
      ctx,
      storefrontId,
      memberships,
    );
    for (const sp of products) {
      if (!productMatchesFilters(sp, filters)) continue;
      if (skipped < skip) {
        skipped += 1;
        continue;
      }
      collected.push(sp);
      if (collected.length >= pageSize) break;
    }
    if (memberships.length < SCAN_BATCH) break;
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

    rows.push(
      listingToCatalogItem(listing, promoInputs, now, {
        description: sku.description ?? null,
      }),
    );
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

export async function loadFacets(ctx: QueryCtx, storefrontSlug?: string) {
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

    if (brandFacets.length > 0 || categoryFacets.length > 0) {
      return {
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
    }

    if (
      (storefront.activeProductCount ?? 0) === 0 &&
      (storefront.activeListingCount ?? 0) === 0
    ) {
      return { categories: [], brands: [] };
    }
    if (storefront.slug !== "ths" && hasGroupedProducts(storefront)) {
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

  const useGroupedCategories = roots.some(
    (category) => category.groupedProductCount !== undefined,
  );
  const useGroupedBrands = brands.some(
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
  if (brandFacets.length > 0) {
    brandCount = brandFacets.filter((facet) => facet.productCount > 0).length;
  } else if (activeListings === 0) {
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
