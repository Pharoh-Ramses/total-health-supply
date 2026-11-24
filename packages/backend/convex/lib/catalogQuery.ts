import type { PaginationOptions, PaginationResult } from "convex/server";
import { v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { distributionClass } from "../schema";
import type { ProductView } from "./skuSearch";
import { available, levelAt, mainLocationId } from "./stock";

export const catalogFilterArgs = {
  website: v.optional(v.union(v.literal("listed"), v.literal("hidden"))),
  stock: v.optional(
    v.union(v.literal("in_stock"), v.literal("low"), v.literal("out")),
  ),
  category: v.optional(v.string()),
  distribution: v.optional(distributionClass),
  photo: v.optional(v.union(v.literal("with"), v.literal("without"))),
};

export type CatalogQuery = {
  view: ProductView;
  search: string;
  searchBy: "name" | "sku";
  website?: "listed" | "hidden";
  stock?: "in_stock" | "low" | "out";
  category?: string;
  distribution?: Doc<"skus">["distributionClass"];
  photo?: "with" | "without";
};

type Scope = {
  ctx: QueryCtx;
  storefrontId: Id<"storefronts"> | null;
  mainId: Id<"locations">;
  categoryId: Id<"categories"> | null;
};

type Loaded = {
  sku: Doc<"skus">;
  listing: Doc<"storefrontListings"> | null;
  onHand: number;
  reserved: number;
};

type Candidates = PaginationResult<Doc<"skus"> | null>;

type Driver = {
  name: string;
  applies: (query: CatalogQuery, scope: Scope) => boolean;
  candidates: (
    query: CatalogQuery,
    scope: Scope,
    opts: PaginationOptions,
  ) => Promise<Candidates>;
};

async function skusFor<T extends { skuId: Id<"skus"> }>(
  ctx: QueryCtx,
  page: PaginationResult<T>,
): Promise<Candidates> {
  return {
    ...page,
    page: await Promise.all(page.page.map((row) => ctx.db.get(row.skuId))),
  };
}

/**
 * Ordered by how narrow each index is. The first driver that applies pages its
 * index, and every other filter is checked on the rows it returns. A query may
 * run only one paginate, so rare filters lead to avoid empty pages.
 */
const DRIVERS: Driver[] = [
  {
    name: "name_search",
    applies: (query) => query.search !== "" && query.searchBy === "name",
    candidates: ({ search, view }, { ctx }, opts) =>
      ctx.db
        .query("skus")
        .withSearchIndex("search_title", (q) =>
          view === "all"
            ? q.search("title", search)
            : q.search("title", search).eq("status", view),
        )
        .paginate(opts),
  },
  {
    name: "sku_prefix",
    applies: (query) => query.search !== "" && query.searchBy === "sku",
    candidates: ({ search }, { ctx }, opts) =>
      ctx.db
        .query("skus")
        .withIndex("by_sku", (q) =>
          q.gte("sku", search).lt("sku", `${search}￿`),
        )
        .paginate(opts),
  },
  {
    name: "category",
    applies: (_, scope) => scope.categoryId !== null,
    candidates: async (_, { ctx, categoryId }, opts) =>
      skusFor(
        ctx,
        await ctx.db
          .query("skuCategories")
          .withIndex("by_category_id_and_list_index", (q) =>
            q.eq("categoryId", categoryId as Id<"categories">),
          )
          .paginate(opts),
      ),
  },
  {
    name: "stocked",
    applies: (query) => query.stock === "in_stock" || query.stock === "low",
    candidates: async (_, { ctx, mainId }, opts) =>
      skusFor(
        ctx,
        await ctx.db
          .query("inventoryLevels")
          .withIndex("by_location", (q) => q.eq("locationId", mainId))
          .paginate(opts),
      ),
  },
  {
    name: "hidden",
    applies: (query, scope) =>
      query.website === "hidden" && scope.storefrontId !== null,
    candidates: async (_, { ctx, storefrontId }, opts) =>
      skusFor(
        ctx,
        await ctx.db
          .query("storefrontListings")
          .withIndex("by_storefront_and_active_and_list_index", (q) =>
            q
              .eq("storefrontId", storefrontId as Id<"storefronts">)
              .eq("active", false),
          )
          .paginate(opts),
      ),
  },
  {
    name: "status",
    applies: (query) => query.view !== "all",
    candidates: ({ view }, { ctx }, opts) =>
      ctx.db
        .query("skus")
        .withIndex("by_status_sku", (q) =>
          q.eq("status", view as Exclude<ProductView, "all">),
        )
        .paginate(opts),
  },
  {
    name: "all",
    applies: () => true,
    candidates: (_, { ctx }, opts) =>
      ctx.db.query("skus").withIndex("by_sku").paginate(opts),
  },
];

function stockOf(row: Loaded) {
  const free = available({ onHand: row.onHand, reserved: row.reserved });
  const threshold = row.sku.lowStockThreshold;
  return { free, low: threshold !== undefined && free <= threshold };
}

function matches(row: Loaded, query: CatalogQuery): boolean {
  const { sku } = row;
  if (query.view !== "all" && sku.status !== query.view) return false;
  if (query.search !== "" && query.searchBy === "sku") {
    if (!sku.sku.startsWith(query.search)) return false;
  }
  const listed = row.listing?.active ?? false;
  if (query.website === "listed" && !listed) return false;
  if (query.website === "hidden" && listed) return false;
  const { free, low } = stockOf(row);
  if (query.stock === "in_stock" && free <= 0) return false;
  if (query.stock === "out" && free > 0) return false;
  if (query.stock === "low" && !low) return false;
  if (query.distribution && sku.distributionClass !== query.distribution)
    return false;
  const hasPhoto = Boolean(sku.photo || sku.imageUrl);
  if (query.photo === "with" && !hasPhoto) return false;
  if (query.photo === "without" && hasPhoto) return false;
  return true;
}

async function load(scope: Scope, sku: Doc<"skus">): Promise<Loaded> {
  const { ctx, storefrontId, mainId } = scope;
  const listing = storefrontId
    ? await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", storefrontId).eq("skuId", sku._id),
        )
        .unique()
    : null;
  const level = await levelAt(ctx, sku._id, mainId);
  return {
    sku,
    listing,
    onHand: level?.onHand ?? 0,
    reserved: level?.reserved ?? 0,
  };
}

async function inCategory(scope: Scope, skuId: Id<"skus">): Promise<boolean> {
  const { ctx, categoryId } = scope;
  if (categoryId === null) return true;
  const link = await ctx.db
    .query("skuCategories")
    .withIndex("by_sku_id_and_category_id", (q) =>
      q.eq("skuId", skuId).eq("categoryId", categoryId),
    )
    .first();
  return link !== null;
}

function toRow(row: Loaded) {
  const { sku, listing } = row;
  const { free, low } = stockOf(row);
  return {
    _id: sku._id,
    sku: sku.sku,
    title: sku.title,
    brand: sku.brand ?? null,
    status: sku.status,
    distributionClass: sku.distributionClass,
    imageUrl: sku.photo?.url ?? sku.imageUrl ?? null,
    listed: listing?.active ?? false,
    retailPrice: listing?.retailPrice ?? null,
    notOnWoo: sku.wooListed === false,
    onHand: row.onHand,
    available: free,
    low,
  };
}

export type CatalogRow = ReturnType<typeof toRow>;

/**
 * One page of products that pass every filter. A page holds at most
 * `numItems` rows and can hold fewer, because filters the driver does not
 * cover drop rows after the read. `isDone` is the only end signal.
 */
export async function catalogPage(
  ctx: QueryCtx,
  query: CatalogQuery,
  storefrontId: Id<"storefronts"> | null,
  opts: PaginationOptions,
): Promise<PaginationResult<CatalogRow>> {
  let categoryId: Id<"categories"> | null = null;
  if (query.category) {
    const slug = query.category;
    const category = await ctx.db
      .query("categories")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (!category) return { page: [], isDone: true, continueCursor: "" };
    categoryId = category._id;
  }
  const scope: Scope = {
    ctx,
    storefrontId,
    mainId: await mainLocationId(ctx),
    categoryId,
  };
  const driver = DRIVERS.find((entry) => entry.applies(query, scope));
  if (!driver) throw new Error("No catalog driver applies.");
  const candidates = await driver.candidates(query, scope, opts);
  const rows: CatalogRow[] = [];
  const seen = new Set<Id<"skus">>();
  for (const sku of candidates.page) {
    if (sku === null || seen.has(sku._id)) continue;
    seen.add(sku._id);
    const loaded = await load(scope, sku);
    if (!matches(loaded, query)) continue;
    if (driver.name !== "category" && !(await inCategory(scope, sku._id)))
      continue;
    rows.push(toRow(loaded));
  }
  return { ...candidates, page: rows };
}

const MAX_GROUP_INLINE_VARIANTS = 25;

type GroupedCandidates = PaginationResult<Doc<"products"> | null>;

type GroupedDriver = {
  name: string;
  applies: (query: CatalogQuery, scope: Scope) => boolean;
  candidates: (
    query: CatalogQuery,
    scope: Scope,
    opts: PaginationOptions,
  ) => Promise<GroupedCandidates>;
};

async function productsFor<T extends { productId: Id<"products"> }>(
  ctx: QueryCtx,
  page: PaginationResult<T>,
): Promise<GroupedCandidates> {
  return {
    ...page,
    page: await Promise.all(page.page.map((row) => ctx.db.get(row.productId))),
  };
}

async function productsForSkuPage<T extends { skuId?: Id<"skus">; productId?: Id<"products"> }>(
  ctx: QueryCtx,
  page: PaginationResult<T>,
): Promise<GroupedCandidates> {
  return {
    ...page,
    page: await Promise.all(
      page.page.map(async (row) => {
        if (row.productId) return await ctx.db.get(row.productId);
        if (!row.skuId) return null;
        const sku = await ctx.db.get(row.skuId);
        return sku?.productId ? await ctx.db.get(sku.productId) : null;
      }),
    ),
  };
}

const GROUPED_DRIVERS: GroupedDriver[] = [
  {
    name: "name_search",
    applies: (query) => query.search !== "" && query.searchBy === "name",
    candidates: ({ search, view }, { ctx }, opts) =>
      ctx.db
        .query("products")
        .withSearchIndex("search_title", (q) =>
          view === "all"
            ? q.search("title", search)
            : q.search("title", search).eq("status", view),
        )
        .paginate(opts),
  },
  {
    name: "sku_prefix",
    applies: (query) => query.search !== "" && query.searchBy === "sku",
    candidates: async ({ search }, { ctx }, opts) =>
      productsForSkuPage(
        ctx,
        await ctx.db
          .query("skus")
          .withIndex("by_sku", (q) =>
            q.gte("sku", search).lt("sku", `${search}\uffff`),
          )
          .paginate(opts),
      ),
  },
  {
    name: "category",
    applies: (_, scope) => scope.categoryId !== null,
    candidates: async (_, { ctx, categoryId }, opts) =>
      productsFor(
        ctx,
        await ctx.db
          .query("productCategories")
          .withIndex("by_category_id_and_list_index", (q) =>
            q.eq("categoryId", categoryId as Id<"categories">),
          )
          .paginate(opts),
      ),
  },
  {
    name: "stocked",
    applies: (query) => query.stock === "in_stock" || query.stock === "low",
    candidates: async (_, { ctx, mainId }, opts) =>
      productsForSkuPage(
        ctx,
        await ctx.db
          .query("inventoryLevels")
          .withIndex("by_location", (q) => q.eq("locationId", mainId))
          .paginate(opts),
      ),
  },
  {
    name: "hidden",
    applies: (query, scope) =>
      query.website === "hidden" && scope.storefrontId !== null,
    candidates: async (_, { ctx, storefrontId }, opts) =>
      productsFor(
        ctx,
        await ctx.db
          .query("storefrontProducts")
          .withIndex("by_storefront_active_list_index", (q) =>
            q
              .eq("storefrontId", storefrontId as Id<"storefronts">)
              .eq("active", false),
          )
          .paginate(opts),
      ),
  },
  {
    name: "status",
    applies: (query) => query.view !== "all",
    candidates: ({ view }, { ctx }, opts) =>
      ctx.db
        .query("products")
        .withIndex("by_status_title", (q) =>
          q.eq("status", view as Exclude<ProductView, "all">),
        )
        .paginate(opts),
  },
  {
    name: "all",
    applies: () => true,
    candidates: (_, { ctx }, opts) =>
      ctx.db.query("products").withIndex("by_status_title").paginate(opts),
  },
];

export type GroupedVariantSummary = {
  _id: Id<"skus">;
  sku: string;
  variantLabel: string;
  status: Doc<"skus">["status"];
  listed: boolean;
  retailPrice: number | null;
  available: number;
};

type LoadedGrouped = {
  product: Doc<"products">;
  storefrontProduct: Doc<"storefrontProducts"> | null;
  listedVariantCount: number;
  minRetailPrice: number | null;
  maxRetailPrice: number | null;
  totalAvailable: number;
  low: boolean;
  primarySkuId: Id<"skus">;
  primarySku: string;
  variants: GroupedVariantSummary[];
  hasMoreVariants: boolean;
};

const STATUS_RANK: Record<Doc<"skus">["status"], number> = {
  active: 0,
  draft: 1,
  archived: 2,
};

async function loadGrouped(
  scope: Scope,
  product: Doc<"products">,
): Promise<LoadedGrouped | null> {
  const { ctx, storefrontId, mainId } = scope;
  const [storefrontProduct, rawChildren, groupListings] = await Promise.all([
    storefrontId
      ? ctx.db
          .query("storefrontProducts")
          .withIndex("by_storefront_product", (q) =>
            q.eq("storefrontId", storefrontId).eq("productId", product._id),
          )
          .unique()
      : Promise.resolve(null),
    ctx.db
      .query("skus")
      .withIndex("by_product", (q) => q.eq("productId", product._id))
      .take(MAX_GROUP_INLINE_VARIANTS + 1),
    storefrontId
      ? ctx.db
          .query("storefrontListings")
          .withIndex("by_storefront_product", (q) =>
            q.eq("storefrontId", storefrontId).eq("productId", product._id),
          )
          .take(MAX_GROUP_INLINE_VARIANTS + 16)
      : Promise.resolve([]),
  ]);

  if (rawChildren.length === 0 && !storefrontProduct) return null;

  const hasMoreVariants =
    rawChildren.length > MAX_GROUP_INLINE_VARIANTS ||
    product.variantCount > MAX_GROUP_INLINE_VARIANTS;
  const children = rawChildren
    .slice(0, MAX_GROUP_INLINE_VARIANTS)
    .sort((a, b) => {
      const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      return rank !== 0 ? rank : a.sku.localeCompare(b.sku);
    });

  const listingBySku = new Map(
    groupListings.map((listing) => [listing.skuId, listing]),
  );
  const listingsTruncated =
    storefrontId !== null &&
    groupListings.length === MAX_GROUP_INLINE_VARIANTS + 16;

  let totalAvailable = 0;
  let low = false;
  const variants: GroupedVariantSummary[] = [];

  for (const child of children) {
    let listing = listingBySku.get(child._id) ?? null;
    if (!listing && listingsTruncated && storefrontId) {
      listing = await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", storefrontId).eq("skuId", child._id),
        )
        .unique();
    }
    const level = await levelAt(ctx, child._id, mainId);
    const free = available(level ?? { onHand: 0, reserved: 0 });
    totalAvailable += free;
    if (
      child.lowStockThreshold !== undefined &&
      free <= child.lowStockThreshold
    ) {
      low = true;
    }
    variants.push({
      _id: child._id,
      sku: child.sku,
      variantLabel: child.variantLabel ?? child.sku,
      status: child.status,
      listed: listing?.active ?? false,
      retailPrice: listing?.retailPrice ?? null,
      available: free,
    });
  }

  const primarySkuId = storefrontProduct?.defaultSkuId ?? variants[0]?._id;
  const primarySku = storefrontProduct?.defaultSku ?? variants[0]?.sku;
  if (!primarySkuId || !primarySku) return null;

  const listedVariantCount = storefrontProduct
    ? storefrontProduct.active
      ? storefrontProduct.variantCount
      : 0
    : variants.filter((variant) => variant.listed).length;

  let minRetailPrice: number | null;
  let maxRetailPrice: number | null;
  if (storefrontProduct) {
    minRetailPrice = storefrontProduct.minRetailPrice;
    maxRetailPrice = storefrontProduct.maxRetailPrice;
  } else {
    const prices = variants
      .map((variant) => variant.retailPrice)
      .filter((price): price is number => price !== null);
    minRetailPrice = prices.length > 0 ? Math.min(...prices) : null;
    maxRetailPrice = prices.length > 0 ? Math.max(...prices) : null;
  }

  return {
    product,
    storefrontProduct,
    listedVariantCount,
    minRetailPrice,
    maxRetailPrice,
    totalAvailable,
    low,
    primarySkuId,
    primarySku,
    variants,
    hasMoreVariants,
  };
}

function matchesGrouped(row: LoadedGrouped, query: CatalogQuery): boolean {
  const { product } = row;
  if (query.view !== "all" && product.status !== query.view) return false;
  const listed = row.listedVariantCount > 0;
  if (query.website === "listed" && !listed) return false;
  if (query.website === "hidden" && listed) return false;
  const inStock =
    row.totalAvailable > 0 || (row.storefrontProduct?.inStock ?? false);
  if (query.stock === "in_stock" && !inStock) return false;
  if (query.stock === "out" && inStock) return false;
  if (query.stock === "low" && !row.low) return false;
  if (query.distribution && product.distributionClass !== query.distribution) {
    return false;
  }
  const hasPhoto = Boolean(product.imageUrl);
  if (query.photo === "with" && !hasPhoto) return false;
  if (query.photo === "without" && hasPhoto) return false;
  return true;
}

async function inProductCategory(
  scope: Scope,
  productId: Id<"products">,
): Promise<boolean> {
  const { ctx, categoryId } = scope;
  if (categoryId === null) return true;
  const link = await ctx.db
    .query("productCategories")
    .withIndex("by_product_and_category", (q) =>
      q.eq("productId", productId).eq("categoryId", categoryId),
    )
    .first();
  return link !== null;
}

function toGroupedRow(row: LoadedGrouped) {
  const { product } = row;
  return {
    _id: product._id,
    title: product.title,
    slug: product.slug,
    brand: product.brand ?? null,
    status: product.status,
    distributionClass: product.distributionClass,
    imageUrl: product.imageUrl ?? null,
    variantCount: product.variantCount,
    listedVariantCount: row.listedVariantCount,
    minRetailPrice: row.minRetailPrice,
    maxRetailPrice: row.maxRetailPrice,
    totalAvailable: row.totalAvailable,
    low: row.low,
    primarySkuId: row.primarySkuId,
    primarySku: row.primarySku,
    variants: row.variants,
    hasMoreVariants: row.hasMoreVariants,
  };
}

export type GroupedCatalogRow = ReturnType<typeof toGroupedRow>;

export async function groupedCatalogPage(
  ctx: QueryCtx,
  query: CatalogQuery,
  storefrontId: Id<"storefronts"> | null,
  opts: PaginationOptions,
): Promise<PaginationResult<GroupedCatalogRow>> {
  let categoryId: Id<"categories"> | null = null;
  if (query.category) {
    const slug = query.category;
    const category = await ctx.db
      .query("categories")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .first();
    if (!category) return { page: [], isDone: true, continueCursor: "" };
    categoryId = category._id;
  }
  const scope: Scope = {
    ctx,
    storefrontId,
    mainId: await mainLocationId(ctx),
    categoryId,
  };
  const driver = GROUPED_DRIVERS.find((entry) => entry.applies(query, scope));
  if (!driver) throw new Error("No grouped catalog driver applies.");
  const candidates = await driver.candidates(query, scope, opts);
  const rows: GroupedCatalogRow[] = [];
  const seen = new Set<Id<"products">>();
  for (const product of candidates.page) {
    if (product === null || seen.has(product._id)) continue;
    seen.add(product._id);
    const loaded = await loadGrouped(scope, product);
    if (!loaded || !matchesGrouped(loaded, query)) continue;
    if (
      driver.name !== "category" &&
      !(await inProductCategory(scope, product._id))
    ) {
      continue;
    }
    rows.push(toGroupedRow(loaded));
  }
  return { ...candidates, page: rows };
}
