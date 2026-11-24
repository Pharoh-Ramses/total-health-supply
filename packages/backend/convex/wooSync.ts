import { v, type Infer } from "convex/values";

import { flattenProduct, isCatalogVisible, normalizeTitle, slugify, type WooExportProduct } from "../scripts/woo-transform";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, type MutationCtx } from "./_generated/server";
import { syncListingsForSku } from "./lib/listings";
import { ensureProductForSku, syncProduct } from "./lib/products";
import { fetchProduct, fetchProductPage, fetchVariations, parseProduct, wooConfigFromEnv } from "./lib/woo";
import { setCategories, uniqueSlug } from "./skus";
import { recordPage } from "./syncs";

const wooUnitV = v.object({
  sku: v.string(),
  title: v.string(),
  slug: v.string(),
  description: v.optional(v.string()),
  brand: v.optional(v.string()),
  imageUrl: v.optional(v.string()),
  wooCommerceId: v.number(),
  wooParentId: v.optional(v.number()),
  variantLabel: v.optional(v.string()),
  wooRetailPrice: v.number(),
  wooCategoryIds: v.array(v.number()),
  distributionClass: v.union(v.literal("otc"), v.literal("provider_only")),
});
export type WooUnit = Infer<typeof wooUnitV>;

const statusV = v.union(v.literal("any"), v.literal("trash"));

/**
 * One page of WooCommerce products per call, then the next call is scheduled.
 * Every run reads the live catalog, then the trash. A full run reads
 * everything; a changes run reads what was modified since the last success.
 */
export const step = internalAction({
  args: {
    runId: v.string(),
    status: statusV,
    page: v.number(),
    modifiedAfter: v.union(v.number(), v.null()),
  },
  handler: async (ctx, args) => {
    const fail = (message: string) =>
      ctx.runMutation(internal.syncs.finish, { source: "woo", runId: args.runId, outcome: "failed", message });
    if ((await ctx.runQuery(internal.syncs.current, { source: "woo", runId: args.runId })) === null) return;
    const config = wooConfigFromEnv(process.env);
    if (config === null) {
      await fail("Set WOO_STORE_URL, WOO_CONSUMER_KEY, and WOO_CONSUMER_SECRET on this Convex deployment.");
      return;
    }
    let units: WooUnit[];
    let unlisted: number[];
    let totalPages: number;
    try {
      const fetched = await fetchProductPage(config, args);
      for (const productId of fetched.variationsOf) {
        const product = fetched.products.find((candidate) => candidate.wooCommerceId === productId);
        if (product) product.variations = await fetchVariations(config, productId);
      }
      ({ units, unlisted } = sortProducts(fetched.products, args.status));
      totalPages = fetched.totalPages;
      if (fetched.malformed > 0) console.warn(`[woo] page ${args.page} skipped ${fetched.malformed} unreadable products`);
    } catch (error) {
      await fail(error instanceof Error ? error.message : "WooCommerce read failed.");
      return;
    }
    try {
      const applied = await ctx.runMutation(internal.wooSync.applyPage, { runId: args.runId, units, unlisted });
      if (!applied) return;
      if (args.page < totalPages) {
        await ctx.scheduler.runAfter(0, internal.wooSync.step, { ...args, page: args.page + 1 });
      } else if (args.status === "any") {
        await ctx.scheduler.runAfter(0, internal.wooSync.step, { ...args, status: "trash", page: 1 });
      } else {
        await ctx.runMutation(internal.syncs.finish, { source: "woo", runId: args.runId, outcome: "ok" });
      }
    } catch (error) {
      await fail(`Saving page ${args.page} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  },
});

function sortProducts(products: WooExportProduct[], status: "any" | "trash") {
  const units: WooUnit[] = [];
  const unlisted: number[] = [];
  for (const product of products) {
    const ids = [product.wooCommerceId, ...(product.variations ?? []).map((variation) => variation.wooCommerceId)];
    const rows = status === "trash" || !isCatalogVisible(product) ? [] : flattenProduct(product);
    if (rows.length === 0) unlisted.push(...ids);
    else units.push(...rows);
  }
  return { units, unlisted };
}

export type UnitPlan =
  | { kind: "update"; sku: Doc<"skus"> }
  | { kind: "secondary" }
  | { kind: "merge"; sku: Doc<"skus"> }
  | { kind: "create"; sku: string; slug: string };

/**
 * The import's merge rules, one product at a time. A known Woo id updates its
 * SKU. A new id under a taken SKU string merges when the titles match, and
 * otherwise gets its own `SKU__id`, as the import did.
 */
export function planUnit(unit: WooUnit, byId: Doc<"skus"> | null, bySku: Doc<"skus"> | null): UnitPlan {
  if (byId) return { kind: "update", sku: byId };
  if (!bySku) return { kind: "create", sku: unit.sku, slug: unit.slug };
  if (bySku.mergedWooCommerceIds?.includes(unit.wooCommerceId)) return { kind: "secondary" };
  if (normalizeTitle(bySku.title) === normalizeTitle(unit.title)) return { kind: "merge", sku: bySku };
  return {
    kind: "create",
    sku: `${unit.sku}__${unit.wooCommerceId}`,
    slug: slugify(`${unit.slug}-${unit.wooCommerceId}`),
  };
}

/**
 * Woo fields always follow Woo. Copy (title, description, brand, class,
 * categories) follows Woo only until staff change the product in the WMS,
 * which sets `updatedAt`. Retail price on the THS site stays with staff. An
 * existing image stays: the import points it at a mirrored copy, not WordPress.
 */
export function updateFor(sku: Doc<"skus">, unit: WooUnit): Partial<Doc<"skus">> {
  const wanted: Partial<Doc<"skus">> = {
    wooRetailPrice: unit.wooRetailPrice,
    wooCategoryIds: unit.wooCategoryIds,
  };
  if (unit.wooParentId !== undefined) {
    wanted.wooParentId = unit.wooParentId;
  }
  if (followsWoo(sku)) {
    Object.assign(wanted, {
      title: unit.title,
      description: unit.description,
      brand: unit.brand,
      distributionClass: unit.distributionClass,
    });
    if (unit.variantLabel !== undefined) {
      wanted.variantLabel = unit.variantLabel;
    }
  }
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(wanted)) {
    if (JSON.stringify(sku[key as keyof Doc<"skus">]) !== JSON.stringify(value)) patch[key] = value;
  }
  if (sku.wooListed === false) patch.wooListed = true;
  return patch as Partial<Doc<"skus">>;
}

function followsWoo(sku: Doc<"skus">): boolean {
  return sku.updatedAt === undefined && sku.status !== "archived";
}

async function categorySlugs(ctx: MutationCtx, wooIds: number[]): Promise<string[]> {
  const slugs: string[] = [];
  for (const wooId of wooIds) {
    const category = await ctx.db
      .query("categories")
      .withIndex("by_woo_commerce_id", (q) => q.eq("wooCommerceId", wooId))
      .first();
    if (category) slugs.push(category.slug);
  }
  return slugs;
}

async function apply(ctx: MutationCtx, unit: WooUnit): Promise<"created" | "updated" | "unchanged"> {
  const byId = await ctx.db
    .query("skus")
    .withIndex("by_woo_commerce_id", (q) => q.eq("wooCommerceId", unit.wooCommerceId))
    .first();
  const bySku = byId
    ? null
    : await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", unit.sku))
        .first();
  const plan = planUnit(unit, byId, bySku);
  switch (plan.kind) {
    case "secondary":
      if (bySku?.wooListed !== false) return "unchanged";
      await ctx.db.patch(bySku._id, { wooListed: true });
      return "updated";
    case "merge":
      await ctx.db.patch(plan.sku._id, {
        mergedWooCommerceIds: [...(plan.sku.mergedWooCommerceIds ?? []), unit.wooCommerceId].sort((a, b) => a - b),
        wooListed: true,
      });
      return "updated";
    case "update": {
      const patch = updateFor(plan.sku, unit);
      if (Object.keys(patch).length === 0) return "unchanged";
      await ctx.db.patch(plan.sku._id, patch);
      if (!followsWoo(plan.sku)) return "updated";
      if ("wooCategoryIds" in patch) {
        await setCategories(ctx, plan.sku._id, await categorySlugs(ctx, unit.wooCategoryIds));
      }
      if (
        ["title", "brand", "description", "distributionClass", "wooCategoryIds", "wooParentId", "variantLabel"].some(
          (key) => key in patch,
        )
      ) {
        const refreshed = await ctx.db.get(plan.sku._id);
        if (refreshed) {
          const product = await ensureProductForSku(ctx, refreshed);
          await syncProduct(ctx, product._id);
        }
        await syncListingsForSku(ctx, plan.sku._id);
      }
      return "updated";
    }
    case "create": {
      const skuId = await ctx.db.insert("skus", {
        sku: plan.sku,
        title: unit.title,
        slug: await uniqueSlug(ctx, plan.slug || slugify(unit.title)),
        description: unit.description,
        brand: unit.brand,
        imageUrl: unit.imageUrl,
        distributionClass: unit.distributionClass,
        status: "active",
        wooCommerceId: unit.wooCommerceId,
        wooParentId: unit.wooParentId,
        variantLabel: unit.variantLabel,
        wooRetailPrice: unit.wooRetailPrice,
        wooCategoryIds: unit.wooCategoryIds,
        mergedWooCommerceIds: [unit.wooCommerceId],
        wooListed: true,
      });
      await setCategories(ctx, skuId, await categorySlugs(ctx, unit.wooCategoryIds));
      const created = await ctx.db.get(skuId);
      if (created) {
        const product = await ensureProductForSku(ctx, created);
        await syncProduct(ctx, product._id);
      }
      await syncListingsForSku(ctx, skuId);
      return "created";
    }
  }
}

export const applyPage = internalMutation({
  args: { runId: v.string(), units: v.array(wooUnitV), unlisted: v.array(v.number()) },
  handler: async (ctx, args) => {
    if ((await ctx.db.query("integrationSyncs").withIndex("by_source", (q) => q.eq("source", "woo")).unique())?.run?.id !== args.runId) {
      return false;
    }
    return await recordPage(ctx, "woo", args.runId, await applyUnits(ctx, args.units, args.unlisted));
  },
});

async function applyUnits(ctx: MutationCtx, units: WooUnit[], unlisted: number[]) {
  const tally = { processed: units.length + unlisted.length, created: 0, updated: 0 };
  for (const unit of units) {
    const outcome = await apply(ctx, unit);
    if (outcome !== "unchanged") tally[outcome] += 1;
  }
  for (const wooId of unlisted) {
    const sku = await ctx.db
      .query("skus")
      .withIndex("by_woo_commerce_id", (q) => q.eq("wooCommerceId", wooId))
      .first();
    if (sku && sku.wooListed !== false) {
      await ctx.db.patch(sku._id, { wooListed: false });
      tally.updated += 1;
    }
  }
  return tally;
}

/** Applies one webhook's product outside any run, and records when it arrived. */
export const applyEvent = internalMutation({
  args: { units: v.array(wooUnitV), unlisted: v.array(v.number()) },
  handler: async (ctx, args) => {
    await applyUnits(ctx, args.units, args.unlisted);
    const row = await ctx.db
      .query("integrationSyncs")
      .withIndex("by_source", (q) => q.eq("source", "woo"))
      .unique();
    if (row) await ctx.db.patch(row._id, { lastEventAt: Date.now() });
    else await ctx.db.insert("integrationSyncs", { source: "woo", run: null, lastEventAt: Date.now() });
    return null;
  },
});

/**
 * One verified webhook delivery. A variation's event re-reads its parent so the
 * import rules see the whole product. A failure here waits for the next scheduled run.
 */
export const handleEvent = internalAction({
  args: { topic: v.string(), body: v.string() },
  handler: async (ctx, args) => {
    try {
      const raw: unknown = JSON.parse(args.body);
      if (typeof raw !== "object" || raw === null || !("id" in raw) || typeof raw.id !== "number") return;
      if (args.topic === "product.deleted") {
        await ctx.runMutation(internal.wooSync.applyEvent, { units: [], unlisted: [raw.id] });
        return;
      }
      const config = wooConfigFromEnv(process.env);
      if (config === null) throw new Error("WooCommerce keys are not set.");
      const record = raw as Record<string, unknown>;
      const parentId = record.type === "variation" && typeof record.parent_id === "number" ? record.parent_id : null;
      const product = parentId === null ? parseProduct(raw) : await fetchProduct(config, parentId);
      if (product === null) throw new Error(`WooCommerce sent product ${raw.id} in a shape this app could not read.`);
      if (product.productType === "variable") product.variations = await fetchVariations(config, product.wooCommerceId);
      const { units, unlisted } = sortProducts([product], product.status === "trash" ? "trash" : "any");
      await ctx.runMutation(internal.wooSync.applyEvent, { units, unlisted });
    } catch (error) {
      console.error(`[woo] webhook ${args.topic} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  },
});
