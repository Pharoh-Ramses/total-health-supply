import { paginationOptsValidator } from "convex/server";
import { v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { staffQuery } from "./lib/access";
import { refreshOrder } from "./lib/orderFlow";
import { actorV, refuse, requireMoney } from "./lib/command";
import { canListDistributionClass } from "./lib/domain";
import {
  MAX_LISTING_CATEGORIES,
  categoriesForSku,
  slugify,
  syncListingsForSku,
  writeListing,
} from "./lib/listings";
import {
  catalogFilterArgs,
  catalogPage,
  groupedCatalogPage,
} from "./lib/catalogQuery";
import { ensureProductForSku, syncProduct } from "./lib/products";
import { productViewV, searchByV } from "./lib/skuSearch";
import {
  available,
  levelAt,
  mainLevel,
  mainLocationId,
  refreshLowStock,
} from "./lib/stock";
import { distributionClass } from "./schema";

const THS = "ths";
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_ROW_LIMIT = 200;

const nullableText = v.optional(v.union(v.string(), v.null()));
const nullableNumber = v.optional(v.union(v.number(), v.null()));

const changesV = v.object({
  title: v.optional(v.string()),
  description: nullableText,
  brand: nullableText,
  variantLabel: nullableText,
  gtin: nullableText,
  distributionClass: v.optional(distributionClass),
  weightOz: nullableNumber,
  lowStockThreshold: nullableNumber,
  qboItemId: nullableText,
  status: v.optional(v.union(v.literal("active"), v.literal("draft"))),
});
type Changes = Infer<typeof changesV>;

export type ListingBlock =
  | "archived_or_draft"
  | "missing_price"
  | "distribution_class"
  | "paused"
  | "no_storefront";

export async function ths(ctx: QueryCtx | MutationCtx) {
  const storefront = await ctx.db
    .query("storefronts")
    .withIndex("by_slug", (q) => q.eq("slug", THS))
    .unique();
  if (!storefront) return null;
  const client = await ctx.db.get(storefront.clientId);
  return client ? { storefront, client } : null;
}

async function thsListing(
  ctx: QueryCtx | MutationCtx,
  storefrontId: Id<"storefronts">,
  skuId: Id<"skus">,
) {
  return await ctx.db
    .query("storefrontListings")
    .withIndex("by_storefront_sku", (q) =>
      q.eq("storefrontId", storefrontId).eq("skuId", skuId),
    )
    .unique();
}

/**
 * Why a product is not on the THS website, in the terms of `clientOffers`
 * and the price rule. Empty exactly when the product is listed.
 */
export function listingBlocks(input: {
  status: Doc<"skus">["status"];
  retailPrice: number;
  distributionClass: Doc<"skus">["distributionClass"];
  storefrontStatus?: Doc<"storefronts">["status"];
  client: {
    status: Doc<"clients">["status"];
    listsOtc: boolean;
    listsProviderOnly: boolean;
  } | null;
}): Array<{ block: ListingBlock; message: string }> {
  const blocks: Array<{ block: ListingBlock; message: string }> = [];
  if (!input.client)
    return [
      { block: "no_storefront", message: "The THS storefront is not set up." },
    ];
  if (input.storefrontStatus === "paused" || input.client.status === "paused")
    blocks.push({
      block: "paused",
      message: "The storefront or its client is paused.",
    });
  if (input.status !== "active")
    blocks.push({
      block: "archived_or_draft",
      message: "Only an active product is shown.",
    });
  if (!(input.retailPrice > 0))
    blocks.push({
      block: "missing_price",
      message: "Set a retail price above zero.",
    });
  const allowed = canListDistributionClass(input.distributionClass, {
    ...input.client,
    kind: "client_storefront",
  });
  if (!allowed.ok)
    blocks.push({ block: "distribution_class", message: allowed.reason });
  return blocks;
}

export async function uniqueSlug(
  ctx: MutationCtx,
  base: string,
): Promise<string> {
  const root = base || "product";
  for (let suffix = 1; suffix < 1000; suffix += 1) {
    const candidate = suffix === 1 ? root : `${root.slice(0, 74)}-${suffix}`;
    const taken = await ctx.db
      .query("skus")
      .withIndex("by_slug", (q) => q.eq("slug", candidate))
      .first();
    if (!taken) return candidate;
  }
  refuse("slug_exhausted", "Could not find a free product address.");
}

function cleanNumber(
  value: number,
  what: string,
  options: { integer?: boolean } = {},
): number {
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    (options.integer && !Number.isSafeInteger(value))
  ) {
    refuse(
      "invalid_number",
      `${what} must be ${options.integer ? "a whole number" : "a number"}, zero or more.`,
    );
  }
  return value;
}

/** Turns supplied changes into a patch. Absent keys stay unchanged; null clears. */
function patchFrom(changes: Changes): Partial<Doc<"skus">> {
  const patch: Record<string, unknown> = {};
  if (changes.title !== undefined) {
    const title = changes.title.trim();
    if (title === "") refuse("missing_title", "A product needs a title.");
    patch.title = title.slice(0, 200);
  }
  for (const key of [
    "description",
    "brand",
    "qboItemId",
    "variantLabel",
    "gtin",
  ] as const) {
    const value = changes[key];
    if (value === undefined) continue;
    const text = value?.trim() ?? "";
    const limit =
      key === "description" ? 5000 : key === "gtin" ? 64 : 120;
    patch[key] = text === "" ? undefined : text.slice(0, limit);
  }
  if (changes.weightOz !== undefined)
    patch.weightOz =
      changes.weightOz === null
        ? undefined
        : cleanNumber(changes.weightOz, "Weight");
  if (changes.lowStockThreshold !== undefined) {
    patch.lowStockThreshold =
      changes.lowStockThreshold === null
        ? undefined
        : cleanNumber(changes.lowStockThreshold, "Low-stock level", {
            integer: true,
          });
  }
  if (changes.distributionClass !== undefined)
    patch.distributionClass = changes.distributionClass;
  if (changes.status !== undefined) patch.status = changes.status;
  return patch as Partial<Doc<"skus">>;
}

async function createProductRow(
  ctx: MutationCtx,
  input: {
    sku: string;
    title: string;
    distributionClass: Doc<"skus">["distributionClass"];
    retailPrice?: number;
    productId?: Id<"products">;
    variantLabel?: string;
    gtin?: string;
    changes?: Changes;
  },
): Promise<Id<"skus">> {
  const sku = input.sku.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._\-/]{0,63}$/.test(sku))
    refuse(
      "invalid_sku",
      "A SKU is 1 to 64 letters, digits, dots, dashes, slashes, or underscores.",
    );
  const existing = await ctx.db
    .query("skus")
    .withIndex("by_sku", (q) => q.eq("sku", sku))
    .unique();
  if (existing) refuse("sku_taken", `SKU ${sku} already exists.`);
  if (input.productId) {
    const parent = await ctx.db.get(input.productId);
    if (!parent) refuse("not_found", "Parent product not found.");
  }
  const title = input.title.trim();
  if (title === "") refuse("missing_title", "A product needs a title.");
  const patch = patchFrom(input.changes ?? {});
  const explicitVariantLabel = input.variantLabel?.trim().slice(0, 120);
  const explicitGtin = input.gtin?.trim().slice(0, 64);
  const skuId = await ctx.db.insert("skus", {
    ...patch,
    ...(input.productId ? { productId: input.productId } : {}),
    ...(explicitVariantLabel ? { variantLabel: explicitVariantLabel } : {}),
    ...(explicitGtin ? { gtin: explicitGtin } : {}),
    sku,
    title: title.slice(0, 200),
    slug: await uniqueSlug(ctx, slugify(title) || slugify(sku)),
    distributionClass: input.distributionClass,
    status: patch.status ?? "active",
    updatedAt: Date.now(),
  });
  const inserted = await ctx.db.get(skuId);
  if (inserted) {
    const product = await ensureProductForSku(ctx, inserted);
    await syncProduct(ctx, product._id);
  }
  const site = await ths(ctx);
  const created = await ctx.db.get(skuId);
  if (site && created) {
    await writeListing(ctx, {
      storefront: site.storefront,
      sku: created,
      retailPrice: cleanNumber(input.retailPrice ?? 0, "Retail price"),
    });
  }
  await syncListingsForSku(ctx, skuId);
  return skuId;
}

export const createProduct = internalMutation({
  args: {
    actor: actorV,
    sku: v.string(),
    title: v.string(),
    distributionClass,
    retailPrice: v.optional(v.number()),
    productId: v.optional(v.id("products")),
    variantLabel: v.optional(v.string()),
    gtin: v.optional(v.string()),
    changes: v.optional(changesV),
  },
  handler: async (ctx, args) => {
    const skuId = await createProductRow(ctx, args);
    await bindItemCompany(ctx, skuId, args.actor, args.changes?.qboItemId);
    return { kind: "created" as const, skuId };
  },
});

async function bindItemCompany(
  ctx: MutationCtx,
  skuId: Id<"skus">,
  actor: { orgId: string },
  itemId: string | null | undefined,
) {
  if (itemId === undefined) return;
  const connection = itemId?.trim()
    ? await ctx.runQuery(internal.qboConnection.snapshot, {
        orgId: actor.orgId,
      })
    : null;
  await ctx.db.patch(skuId, {
    qboItemCompany: connection
      ? {
          orgId: actor.orgId,
          realmId: connection.realmId,
          environment: connection.environment,
        }
      : undefined,
  });
}

async function refreshProductOrders(
  ctx: MutationCtx,
  skuId: Id<"skus">,
  cursor: string | null,
) {
  const page = await ctx.db
    .query("fulfillmentLines")
    .withIndex("by_sku", (q) => q.eq("skuId", skuId))
    .paginate({ numItems: 50, cursor });
  const seen = new Set<Id<"fulfillmentOrders">>();
  for (const line of page.page) {
    if (seen.has(line.orderId)) continue;
    seen.add(line.orderId);
    const order = await ctx.db.get(line.orderId);
    if (order && order.status !== "shipped" && order.status !== "cancelled")
      await refreshOrder(ctx, order._id);
  }
  if (!page.isDone)
    await ctx.scheduler.runAfter(0, internal.skus.refreshProductOrdersPage, {
      skuId,
      cursor: page.continueCursor,
    });
}

export const refreshProductOrdersPage = internalMutation({
  args: { skuId: v.id("skus"), cursor: v.union(v.string(), v.null()) },
  handler: async (ctx, args) => {
    await refreshProductOrders(ctx, args.skuId, args.cursor);
  },
});

async function applyChanges(
  ctx: MutationCtx,
  sku: Doc<"skus">,
  changes: Changes,
  actor: { orgId: string },
) {
  const patch = patchFrom(changes);
  await bindItemCompany(ctx, sku._id, actor, changes.qboItemId);
  await ctx.db.patch(sku._id, { ...patch, updatedAt: Date.now() });
  if (sku.productId) await syncProduct(ctx, sku.productId);
  await syncListingsForSku(ctx, sku._id);
  if ("lowStockThreshold" in patch) await refreshLowStock(ctx, sku._id);
  if ("weightOz" in patch) await refreshProductOrders(ctx, sku._id, null);
}

/** Saves only the fields supplied. The slug, photos, and QuickBooks link stay unless named. */
export const editProduct = internalMutation({
  args: { actor: actorV, skuId: v.id("skus"), changes: changesV },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    if (!sku) refuse("not_found", "Product not found.");
    if (sku.status === "archived")
      refuse("archived", "Restore the product before editing it.");
    await applyChanges(ctx, sku, args.changes, args.actor);
    return { kind: "saved" as const };
  },
});

export async function setCategories(
  ctx: MutationCtx,
  skuId: Id<"skus">,
  slugs: string[],
) {
  if (slugs.length > MAX_LISTING_CATEGORIES)
    refuse(
      "too_many_categories",
      `A product can have at most ${MAX_LISTING_CATEGORIES} categories.`,
    );
  const wanted = new Map<Id<"categories">, Doc<"categories">>();
  for (const slug of slugs) {
    const category = await ctx.db
      .query("categories")
      .withIndex("by_slug", (q) => q.eq("slug", slug.trim()))
      .unique();
    if (!category) refuse("unknown_category", `No category ${slug}.`);
    wanted.set(category._id, category);
  }
  const current = await ctx.db
    .query("skuCategories")
    .withIndex("by_sku", (q) => q.eq("skuId", skuId))
    .collect();
  for (const membership of current) {
    if (wanted.has(membership.categoryId)) {
      wanted.delete(membership.categoryId);
      continue;
    }
    await ctx.db.delete(membership._id);
    const category = await ctx.db.get(membership.categoryId);
    if (category)
      await ctx.db.patch(category._id, {
        productCount: Math.max(0, category.productCount - 1),
      });
  }
  for (const category of wanted.values()) {
    await ctx.db.insert("skuCategories", {
      skuId,
      categoryId: category._id,
      listIndex: category.productCount,
    });
    await ctx.db.patch(category._id, {
      productCount: category.productCount + 1,
    });
  }
}

/** Price and categories for the THS listing. A price of zero hides the product. */
export const setListing = internalMutation({
  args: {
    actor: actorV,
    skuId: v.id("skus"),
    retailPrice: v.optional(v.number()),
    categorySlugs: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    if (!sku) refuse("not_found", "Product not found.");
    const site = await ths(ctx);
    if (!site) refuse("no_storefront", "The THS storefront is not set up.");
    if (args.categorySlugs) {
      await setCategories(ctx, sku._id, args.categorySlugs);
      if (sku.productId) await syncProduct(ctx, sku.productId);
    }
    const listing = await thsListing(ctx, site.storefront._id, sku._id);
    const retailPrice =
      args.retailPrice === undefined
        ? (listing?.retailPrice ?? 0)
        : cleanNumber(args.retailPrice, "Retail price");
    await writeListing(ctx, { storefront: site.storefront, sku, retailPrice });
    if (args.categorySlugs !== undefined || args.retailPrice !== undefined)
      await syncListingsForSku(ctx, sku._id);
    return { kind: "saved" as const };
  },
});

/** Hides the product from the default product view and every storefront. Reservations and purchasing stay. */
export const archive = internalMutation({
  args: { actor: actorV, skuId: v.id("skus") },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    if (!sku) refuse("not_found", "Product not found.");
    await ctx.db.patch(sku._id, { status: "archived", updatedAt: Date.now() });
    if (sku.productId) await syncProduct(ctx, sku.productId);
    await syncListingsForSku(ctx, sku._id);
    return { kind: "archived" as const };
  },
});

export const restore = internalMutation({
  args: { actor: actorV, skuId: v.id("skus") },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    if (!sku) refuse("not_found", "Product not found.");
    await ctx.db.patch(sku._id, { status: "draft", updatedAt: Date.now() });
    if (sku.productId) await syncProduct(ctx, sku.productId);
    await syncListingsForSku(ctx, sku._id);
    return { kind: "restored" as const };
  },
});

/** Leaves `updatedAt` alone, since cost is not a Woo field and setting it must not stop the product following Woo. */
export const setCost = internalMutation({
  args: { actor: actorV, skuId: v.id("skus"), cost: v.union(v.number(), v.null()) },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    if (!sku) refuse("not_found", "Product not found.");
    const cost = args.cost === null ? undefined : requireMoney(args.cost, "Cost");
    if (sku.cost !== cost) {
      await ctx.db.patch(sku._id, { cost });
      await syncListingsForSku(ctx, sku._id);
    }
    return null;
  },
});

export const generatePhotoUploadUrl = internalMutation({
  args: { actor: actorV, skuId: v.id("skus") },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    if (!sku) refuse("not_found", "Product not found.");
    return {
      kind: "upload_url" as const,
      url: await ctx.storage.generateUploadUrl(),
    };
  },
});

/**
 * Makes an uploaded file the product's one photo. A rejected file is deleted
 * and the result says so; throwing would roll the delete back.
 * The replaced file is deleted only after the product points at the new one.
 */
export const attachPhoto = internalMutation({
  args: { actor: actorV, skuId: v.id("skus"), storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    const meta = await ctx.db.system.get(args.storageId);
    if (!meta) refuse("upload_missing", "The upload was not found. Try again.");
    const contentType = meta.contentType ?? "";
    const typeOk = (PHOTO_TYPES as readonly string[]).includes(contentType);
    if (!sku || !typeOk || meta.size > PHOTO_MAX_BYTES) {
      await ctx.storage.delete(args.storageId);
      return {
        kind: "rejected" as const,
        message: sku
          ? `Use a JPEG, PNG, or WebP image up to ${PHOTO_MAX_BYTES / 1024 / 1024} MB.`
          : "Product not found.",
      };
    }
    const url = await ctx.storage.getUrl(args.storageId);
    if (!url) refuse("upload_missing", "The upload was not found. Try again.");
    const previous = sku.photo;
    await ctx.db.patch(sku._id, {
      photo: {
        storageId: args.storageId,
        url,
        contentType,
        size: meta.size,
        uploadedAt: Date.now(),
      },
      updatedAt: Date.now(),
    });
    if (sku.productId) await syncProduct(ctx, sku.productId);
    await syncListingsForSku(ctx, sku._id);
    if (previous && previous.storageId !== args.storageId)
      await ctx.storage.delete(previous.storageId);
    return { kind: "attached" as const, url };
  },
});

/** Removes the primary photo and any legacy fallback from the product. */
export const removePhoto = internalMutation({
  args: { actor: actorV, skuId: v.id("skus") },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    if (!sku) refuse("not_found", "Product not found.");
    if (!sku.photo && !sku.imageUrl) return { kind: "none" as const };
    await ctx.db.patch(sku._id, {
      photo: undefined,
      imageUrl: undefined,
      updatedAt: Date.now(),
    });
    if (sku.productId) await syncProduct(ctx, sku.productId);
    await syncListingsForSku(ctx, sku._id);
    if (sku.photo) await ctx.storage.delete(sku.photo.storageId);
    return { kind: "removed" as const };
  },
});

const importRowV = v.object({
  line: v.number(),
  sku: v.string(),
  title: v.optional(v.string()),
  brand: v.optional(v.string()),
  distributionClass: v.optional(distributionClass),
  qboItemId: v.optional(v.string()),
  status: v.optional(v.union(v.literal("active"), v.literal("draft"))),
});

/**
 * Catalog CSV. Existing products change only in the columns the file fills;
 * new products are listed once they have a retail price. Stock is never touched. The batch
 * is all or nothing.
 */
export const importRows = internalMutation({
  args: { actor: actorV, rows: v.array(importRowV) },
  handler: async (ctx, args) => {
    if (args.rows.length === 0) refuse("no_rows", "The file has no rows.");
    if (args.rows.length > IMPORT_ROW_LIMIT)
      refuse(
        "too_many_rows",
        `Import at most ${IMPORT_ROW_LIMIT} rows at a time.`,
      );
    const seen = new Set<string>();
    let created = 0;
    let updated = 0;
    for (const row of args.rows) {
      const skuText = row.sku.trim();
      if (seen.has(skuText))
        refuse("duplicate_sku", `Line ${row.line}: ${skuText} appears twice.`);
      seen.add(skuText);
      const changes: Changes = {
        ...(row.title?.trim() ? { title: row.title } : {}),
        ...(row.brand?.trim() ? { brand: row.brand } : {}),
        ...(row.distributionClass
          ? { distributionClass: row.distributionClass }
          : {}),
        ...(row.qboItemId?.trim() ? { qboItemId: row.qboItemId } : {}),
        ...(row.status ? { status: row.status } : {}),
      };
      const existing = await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", skuText))
        .unique();
      try {
        if (existing) {
          if (existing.status === "archived")
            refuse("archived", `${skuText} is archived.`);
          await applyChanges(ctx, existing, changes, args.actor);
          updated += 1;
        } else {
          if (!row.title?.trim())
            refuse("missing_title", `${skuText} is new and needs a title.`);
          const createdId = await createProductRow(ctx, {
            sku: skuText,
            title: row.title,
            distributionClass: row.distributionClass ?? "unclassified",
            changes: { ...changes, title: undefined },
          });
          await bindItemCompany(ctx, createdId, args.actor, changes.qboItemId);
          created += 1;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Row failed.";
        const data = (error as { data?: { message?: string } }).data;
        refuse("import_row", `Line ${row.line}: ${data?.message ?? message}`);
      }
    }
    return { kind: "imported" as const, created, updated };
  },
});

export const productsPage = staffQuery({
  args: {
    view: v.optional(productViewV),
    search: v.optional(v.string()),
    searchBy: v.optional(searchByV),
    ...catalogFilterArgs,
    paginationOpts: paginationOptsValidator,
  },
  handler: async (
    ctx,
    { paginationOpts, view, search, searchBy, ...filters },
  ) => {
    const site = await ths(ctx);
    return await catalogPage(
      ctx,
      {
        ...filters,
        view: view ?? "active",
        search: search?.trim() ?? "",
        searchBy: searchBy ?? "name",
      },
      site?.storefront._id ?? null,
      paginationOpts,
    );
  },
});

export const groupedProductsPage = staffQuery({
  args: {
    view: v.optional(productViewV),
    search: v.optional(v.string()),
    searchBy: v.optional(searchByV),
    ...catalogFilterArgs,
    paginationOpts: paginationOptsValidator,
  },
  handler: async (
    ctx,
    { paginationOpts, view, search, searchBy, ...filters },
  ) => {
    const site = await ths(ctx);
    return await groupedCatalogPage(
      ctx,
      {
        ...filters,
        view: view ?? "active",
        search: search?.trim() ?? "",
        searchBy: searchBy ?? "name",
      },
      site?.storefront._id ?? null,
      paginationOpts,
    );
  },
});

export const productDetail = staffQuery({
  args: { skuId: v.id("skus") },
  handler: async (ctx, args) => {
    const sku = await ctx.db.get(args.skuId);
    if (!sku) return null;
    const site = await ths(ctx);
    const listing = site
      ? await thsListing(ctx, site.storefront._id, sku._id)
      : null;
    const level = await mainLevel(ctx, sku._id);
    const group = sku.productId ? await ctx.db.get(sku.productId) : null;
    const [siblings, groupListings, mainId] = group
      ? await Promise.all([
          ctx.db
            .query("skus")
            .withIndex("by_product", (q) => q.eq("productId", group._id))
            .take(1024),
          site
            ? ctx.db
                .query("storefrontListings")
                .withIndex("by_storefront_product", (q) =>
                  q
                    .eq("storefrontId", site.storefront._id)
                    .eq("productId", group._id),
                )
                .take(1024)
            : Promise.resolve([]),
          mainLocationId(ctx),
        ])
      : [[], [], null];
    const listingBySku = new Map(
      groupListings.map((entry) => [entry.skuId, entry]),
    );
    const variants = (
      await Promise.all(
        siblings.map(async (sibling) => {
          const sibListing =
            listingBySku.get(sibling._id) ??
            (site
              ? await thsListing(ctx, site.storefront._id, sibling._id)
              : null);
          const sibLevel = mainId
            ? await levelAt(ctx, sibling._id, mainId)
            : null;
          return {
            _id: sibling._id,
            sku: sibling.sku,
            variantLabel: sibling.variantLabel ?? sibling.sku,
            status: sibling.status,
            listed: sibListing?.active ?? false,
            retailPrice: sibListing?.retailPrice ?? null,
            available: available(sibLevel ?? { onHand: 0, reserved: 0 }),
          };
        }),
      )
    ).sort((a, b) => a.sku.localeCompare(b.sku));

    return {
      product: {
        _id: sku._id,
        sku: sku.sku,
        title: sku.title,
        slug: sku.slug,
        variantLabel: sku.variantLabel ?? null,
        gtin: sku.gtin ?? null,
        description: sku.description ?? null,
        brand: sku.brand ?? null,
        status: sku.status,
        distributionClass: sku.distributionClass,
        weightOz: sku.weightOz ?? null,
        lowStockThreshold: sku.lowStockThreshold ?? null,
        qboItemId: sku.qboItemId ?? null,
        photoUrl: sku.photo?.url ?? null,
        legacyImageUrl: sku.imageUrl ?? null,
        legacyQbOnHand: sku.qbOnHand ?? null,
      },
      productGroup: group
        ? {
            _id: group._id,
            title: group.title,
            slug: group.slug,
            variantCount: group.variantCount,
          }
        : null,
      variants,
      listing: listing
        ? { listed: listing.active, retailPrice: listing.retailPrice }
        : null,
      categories: await categoriesForSku(ctx, sku._id),
      stock: { ...level, available: available(level) },
      listingBlocks: listingBlocks({
        ...sku,
        retailPrice: listing?.retailPrice ?? 0,
        storefrontStatus: site?.storefront.status,
        client: site?.client ?? null,
      }),
    };
  },
});

export const categoryOptions = staffQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("categories").take(1000);
    const titles = new Map(rows.map((row) => [row._id, row.title]));
    return rows
      .map((row) => ({
        slug: row.slug,
        title: row.title,
        parent: row.parentId ? (titles.get(row.parentId) ?? null) : null,
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
  },
});
