import type { PaginationOptions, PaginationResult } from "convex/server";
import { v } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { distributionClass } from "../schema";
import type { ProductView } from "./skuSearch";
import { available, levelAt, mainLocationId } from "./stock";

export const catalogFilterArgs = {
  website: v.optional(v.union(v.literal("published"), v.literal("hidden"))),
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
  website?: "published" | "hidden";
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
  const published = row.listing?.active ?? false;
  if (query.website === "published" && !published) return false;
  if (query.website === "hidden" && published) return false;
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
    published: listing?.active ?? false,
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
