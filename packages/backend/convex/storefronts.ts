import { paginationOptsValidator, type PaginationResult } from "convex/server";
import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { publicQuery, staffMutation, staffQuery } from "./lib/access";
import {
  catalogItemValidator,
  catalogPageValidator,
  catalogSortValidator,
  loadCatalogPage,
  loadCatalogStats,
  loadFacets,
  loadFeaturedListings,
  loadListingBySlug,
  loadListingsByIds,
  loadSitemapListings,
  searchListings,
  searchListingsPage,
  stockFilterValidator,
} from "./lib/catalog";
import {
  catalogRuleV,
  evaluateClientOffer,
  marginPercentOf,
  normalizeCatalogRule,
  overrideDecisionV,
  pricingRuleV,
  validatePricingRule,
  type OverrideDecision,
} from "./lib/clientCatalog";
import { actorV, refuse, requireMoney } from "./lib/command";
import { distributionClass } from "./lib/domain";
import {
  brandSlug,
  categoriesForSku,
  loadClientOfferDecision,
  loadThsRetailPriceForSku,
  syncListingsForSku,
  writeListing,
} from "./lib/listings";
import { syncStorefrontProduct } from "./lib/products";
import { scheduleStorefrontConvergence } from "./migrations";

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function cleanOptionalText(
  value: string | null | undefined,
  maxLength: number,
): string | undefined {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? undefined : trimmed.slice(0, maxLength);
}

function cleanOptionalEmail(
  value: string | null | undefined,
): string | undefined {
  const trimmed = value?.trim().toLowerCase() ?? "";
  if (trimmed === "") return undefined;
  if (!EMAIL_PATTERN.test(trimmed)) {
    refuse("invalid_email", "Enter a valid contact email address.");
  }
  return trimmed;
}

async function resolveThsStorefrontId(
  ctx: QueryCtx | MutationCtx,
  storefront: Doc<"storefronts">,
): Promise<Id<"storefronts"> | null> {
  if (storefront.slug === "ths") return storefront._id;
  const ths = await ctx.db
    .query("storefronts")
    .withIndex("by_slug", (q) => q.eq("slug", "ths"))
    .unique();
  return ths?._id ?? null;
}

const facetItemValidator = v.object({
  slug: v.string(),
  title: v.string(),
  productCount: v.number(),
});

export const list = staffQuery({
  args: {},
  handler: async (ctx) => {
    const storefronts = await ctx.db.query("storefronts").take(64);
    const rows = await Promise.all(
      storefronts.map(async (storefront) => {
        const { webhookSecret: _webhookSecret, ...safeStorefront } = storefront;
        const client = await ctx.db.get(storefront.clientId);
        return {
          ...safeStorefront,
          clientSlug: client?.slug ?? "unknown",
          clientName: client?.name ?? "Unknown client",
        };
      }),
    );
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const getBySlug = staffQuery({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug.trim().toLowerCase()))
      .unique();
    if (!storefront) return null;
    const { webhookSecret: _webhookSecret, ...safeStorefront } = storefront;
    const client = await ctx.db.get(storefront.clientId);
    return { ...safeStorefront, client };
  },
});

export const stats = publicQuery({
  args: { storefrontSlug: v.string() },
  returns: v.object({
    listingCount: v.number(),
    inStockCount: v.number(),
    brandCount: v.number(),
  }),
  handler: async (ctx, args) => {
    return await loadCatalogStats(ctx, args.storefrontSlug);
  },
});

export const upsert = staffMutation({
  args: {
    slug: v.string(),
    name: v.string(),
    clientSlug: v.string(),
    status: v.optional(v.union(v.literal("active"), v.literal("paused"))),
    paymentNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const slug = args.slug.trim().toLowerCase();
    const client = await ctx.db
      .query("clients")
      .withIndex("by_slug", (q) =>
        q.eq("slug", args.clientSlug.trim().toLowerCase()),
      )
      .unique();
    if (!client) throw new Error(`Unknown client ${args.clientSlug}`);

    const existing = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();

    const fields = {
      slug,
      name: args.name.trim(),
      clientId: client._id,
      status: args.status ?? "active",
      paymentNote: args.paymentNote,
    };

    if (existing) {
      await ctx.db.patch(existing._id, fields);
      if (existing.clientId !== client._id || existing.status !== fields.status) {
        await scheduleStorefrontConvergence(ctx, existing._id);
      }
      return existing._id;
    }

    const storefrontId = await ctx.db.insert("storefronts", {
      ...fields,
      activeListingCount: 0,
      inStockListingCount: 0,
      nextListIndex: 0,
    });
    await scheduleStorefrontConvergence(ctx, storefrontId);
    return storefrontId;
  },
});

/** Sets a SKU's retail price on one storefront. The listing shows only when the storefront's client is offered the SKU; `active` is accepted for older callers and ignored. */
export const upsertListing = staffMutation({
  args: {
    storefrontSlug: v.string(),
    sku: v.string(),
    retailPrice: v.number(),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if (!(args.retailPrice >= 0)) {
      throw new Error("Retail price must be zero or greater.");
    }

    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) =>
        q.eq("slug", args.storefrontSlug.trim().toLowerCase()),
      )
      .unique();
    if (!storefront)
      throw new Error(`Unknown storefront ${args.storefrontSlug}`);

    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", args.sku.trim()))
      .unique();
    if (!sku) throw new Error(`Unknown SKU ${args.sku}`);

    return await writeListing(ctx, {
      storefront,
      sku,
      retailPrice: args.retailPrice,
    });
  },
});

export const catalogPage = publicQuery({
  args: {
    storefrontSlug: v.string(),
    now: v.number(),
    page: v.optional(v.number()),
    pageSize: v.optional(v.number()),
    sort: v.optional(catalogSortValidator),
    categorySlug: v.optional(v.string()),
    brandSlug: v.optional(v.string()),
    stock: v.optional(stockFilterValidator),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: catalogPageValidator,
  handler: async (ctx, args) => {
    return await loadCatalogPage(ctx, {
      storefrontSlug: args.storefrontSlug,
      now: args.now,
      page: args.page ?? 1,
      pageSize: args.pageSize ?? 48,
      sort: args.sort ?? "title-asc",
      categorySlug: args.categorySlug,
      brandSlug: args.brandSlug,
      stock: args.stock,
      cursor: args.cursor,
      includeWholesale: false,
    });
  },
});

/** The storefront catalog with each listing's wholesale cost, for merchandisers on /manage. */
export const manageCatalogPage = staffQuery({
  args: {
    storefrontSlug: v.string(),
    now: v.number(),
    page: v.optional(v.number()),
    pageSize: v.optional(v.number()),
    sort: v.optional(catalogSortValidator),
    categorySlug: v.optional(v.string()),
    brandSlug: v.optional(v.string()),
    stock: v.optional(stockFilterValidator),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  returns: catalogPageValidator,
  handler: async (ctx, args) => {
    return await loadCatalogPage(ctx, {
      storefrontSlug: args.storefrontSlug,
      now: args.now,
      page: args.page ?? 1,
      pageSize: args.pageSize ?? 48,
      sort: args.sort ?? "title-asc",
      categorySlug: args.categorySlug,
      brandSlug: args.brandSlug,
      stock: args.stock,
      cursor: args.cursor,
      includeWholesale: true,
    });
  },
});

export const getListingBySlug = publicQuery({
  args: {
    storefrontSlug: v.string(),
    slug: v.string(),
    now: v.number(),
  },
  returns: v.union(catalogItemValidator, v.null()),
  handler: async (ctx, args) => {
    return await loadListingBySlug(
      ctx,
      args.storefrontSlug,
      args.slug,
      args.now,
    );
  },
});

export const getListingsByIds = publicQuery({
  args: {
    storefrontSlug: v.string(),
    skuIds: v.array(v.string()),
    now: v.number(),
  },
  returns: v.array(catalogItemValidator),
  handler: async (ctx, args) => {
    return await loadListingsByIds(
      ctx,
      args.storefrontSlug,
      args.skuIds,
      args.now,
    );
  },
});

export const search = publicQuery({
  args: {
    storefrontSlug: v.string(),
    query: v.string(),
    limit: v.number(),
    now: v.number(),
  },
  returns: v.array(catalogItemValidator),
  handler: async (ctx, args) => {
    return await searchListings(
      ctx,
      args.storefrontSlug,
      args.query,
      args.limit,
      args.now,
    );
  },
});

export const searchPage = publicQuery({
  args: {
    storefrontSlug: v.string(),
    query: v.string(),
    cursor: v.union(v.string(), v.null()),
    now: v.number(),
  },
  returns: v.object({
    products: v.array(catalogItemValidator),
    isDone: v.boolean(),
    continueCursor: v.string(),
  }),
  handler: async (ctx, args) => await searchListingsPage(ctx, args),
});

export const facets = publicQuery({
  args: {
    storefrontSlug: v.string(),
    now: v.number(),
    categorySlug: v.optional(v.string()),
    brandSlug: v.optional(v.string()),
  },
  returns: v.object({
    brands: v.array(facetItemValidator),
    categories: v.array(facetItemValidator),
    scoped: v.optional(v.object({ categories: v.boolean(), brands: v.boolean() })),
  }),
  handler: async (ctx, args) => {
    return await loadFacets(ctx, args.storefrontSlug, {
      categorySlug: args.categorySlug,
      brandSlug: args.brandSlug,
    });
  },
});

export const featured = publicQuery({
  args: {
    storefrontSlug: v.string(),
    now: v.number(),
    limit: v.optional(v.number()),
  },
  returns: v.array(catalogItemValidator),
  handler: async (ctx, args) => {
    return await loadFeaturedListings(
      ctx,
      args.storefrontSlug,
      args.limit ?? 8,
      args.now,
    );
  },
});

export const sitemapPage = publicQuery({
  args: {
    storefrontSlug: v.string(),
    pageIndex: v.number(),
    pageSize: v.number(),
  },
  returns: v.array(v.object({ slug: v.string() })),
  handler: async (ctx, args) => {
    return await loadSitemapListings(
      ctx,
      args.storefrontSlug,
      args.pageIndex,
      args.pageSize,
    );
  },
});

export const createConnection = internalMutation({
  args: {
    actor: actorV,
    slug: v.string(),
    name: v.string(),
    status: v.optional(v.union(v.literal("active"), v.literal("paused"))),
    contactEmail: v.optional(v.string()),
    listsOtc: v.boolean(),
    listsProviderOnly: v.boolean(),
    packingSlipName: v.optional(v.string()),
    hideSupplierIdentity: v.boolean(),
    paymentNote: v.optional(v.string()),
    catalogRule: v.optional(catalogRuleV),
    pricingRule: v.optional(pricingRuleV),
  },
  handler: async (ctx, args) => {
    const slug = args.slug.trim().toLowerCase();
    if (!SLUG_PATTERN.test(slug)) {
      refuse(
        "invalid_slug",
        "Slug must use lowercase letters, digits, and hyphens (1 to 64 characters).",
      );
    }
    const name = args.name.trim();
    if (!name) {
      refuse("missing_name", "Storefront name is required.");
    }

    const [existingStorefront, existingClient] = await Promise.all([
      ctx.db
        .query("storefronts")
        .withIndex("by_slug", (q) => q.eq("slug", slug))
        .unique(),
      ctx.db
        .query("clients")
        .withIndex("by_slug", (q) => q.eq("slug", slug))
        .unique(),
    ]);
    if (existingStorefront || existingClient) {
      refuse("slug_taken", `Slug ${slug} is already in use.`);
    }

    const contactEmail = cleanOptionalEmail(args.contactEmail);
    const packingSlipName = cleanOptionalText(args.packingSlipName, 120);
    const paymentNote = cleanOptionalText(args.paymentNote, 500);
    const status = args.status ?? "active";
    const catalogRule = normalizeCatalogRule(
      args.catalogRule ?? { kind: "all" },
    );
    const validatedPricing = validatePricingRule(
      args.pricingRule ?? { kind: "manual" },
    );
    if (!validatedPricing.ok) {
      refuse(validatedPricing.code, validatedPricing.message);
    }

    const clientId = await ctx.db.insert("clients", {
      slug,
      name: name.slice(0, 120),
      status,
      ...(contactEmail ? { contactEmail } : {}),
      listsOtc: args.listsOtc,
      listsProviderOnly: args.listsProviderOnly,
      ...(packingSlipName ? { packingSlipName } : {}),
      hideSupplierIdentity: args.hideSupplierIdentity,
      catalogRule,
      pricingRule: validatedPricing.rule,
    });

    const storefrontId = await ctx.db.insert("storefronts", {
      slug,
      name: name.slice(0, 120),
      clientId,
      status,
      ...(paymentNote ? { paymentNote } : {}),
      activeListingCount: 0,
      inStockListingCount: 0,
      nextListIndex: 0,
      activeProductCount: 0,
      inStockProductCount: 0,
      nextProductListIndex: 0,
    });

    await scheduleStorefrontConvergence(ctx, storefrontId);
    return { clientId, storefrontId, slug };
  },
});

export const updateSettings = internalMutation({
  args: {
    actor: actorV,
    storefrontId: v.id("storefronts"),
    name: v.optional(v.string()),
    status: v.optional(v.union(v.literal("active"), v.literal("paused"))),
    contactEmail: v.optional(v.union(v.string(), v.null())),
    listsOtc: v.optional(v.boolean()),
    listsProviderOnly: v.optional(v.boolean()),
    packingSlipName: v.optional(v.union(v.string(), v.null())),
    hideSupplierIdentity: v.optional(v.boolean()),
    paymentNote: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) refuse("not_found", "Storefront not found.");
    const client = await ctx.db.get(storefront.clientId);
    if (!client) refuse("not_found", "Client not found.");

    const storefrontPatch: Partial<Doc<"storefronts">> = {};
    const clientPatch: Partial<Doc<"clients">> = {};

    if (args.name !== undefined) {
      const name = args.name.trim();
      if (!name) refuse("missing_name", "Storefront name is required.");
      const cleanName = name.slice(0, 120);
      storefrontPatch.name = cleanName;
      clientPatch.name = cleanName;
    }
    if (args.status !== undefined) {
      storefrontPatch.status = args.status;
      clientPatch.status = args.status;
    }
    if (args.paymentNote !== undefined) {
      storefrontPatch.paymentNote = cleanOptionalText(args.paymentNote, 500);
    }
    if (args.contactEmail !== undefined) {
      clientPatch.contactEmail = cleanOptionalEmail(args.contactEmail);
    }
    if (args.listsOtc !== undefined) {
      clientPatch.listsOtc = args.listsOtc;
    }
    if (args.listsProviderOnly !== undefined) {
      clientPatch.listsProviderOnly = args.listsProviderOnly;
    }
    if (args.packingSlipName !== undefined) {
      clientPatch.packingSlipName = cleanOptionalText(
        args.packingSlipName,
        120,
      );
    }
    if (args.hideSupplierIdentity !== undefined) {
      clientPatch.hideSupplierIdentity = args.hideSupplierIdentity;
    }

    const offerChanged =
      (args.status !== undefined &&
        (args.status !== storefront.status || args.status !== client.status)) ||
      (args.listsOtc !== undefined && args.listsOtc !== client.listsOtc) ||
      (args.listsProviderOnly !== undefined &&
        args.listsProviderOnly !== client.listsProviderOnly);

    if (Object.keys(storefrontPatch).length > 0) {
      await ctx.db.patch(storefront._id, storefrontPatch);
    }
    if (Object.keys(clientPatch).length > 0) {
      await ctx.db.patch(client._id, clientPatch);
    }
    if (offerChanged) {
      await scheduleStorefrontConvergence(ctx, storefront._id);
    }

    return { kind: "saved" as const, converged: offerChanged };
  },
});

export const setCatalogRule = internalMutation({
  args: {
    actor: actorV,
    storefrontId: v.id("storefronts"),
    catalogRule: catalogRuleV,
  },
  handler: async (ctx, args) => {
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) refuse("not_found", "Storefront not found.");
    const client = await ctx.db.get(storefront.clientId);
    if (!client) refuse("not_found", "Client not found.");

    const catalogRule = normalizeCatalogRule(args.catalogRule);
    await ctx.db.patch(client._id, { catalogRule });
    const generation = await scheduleStorefrontConvergence(ctx, storefront._id);
    return { kind: "saved" as const, catalogRule, generation };
  },
});

export const setCatalogOverride = internalMutation({
  args: {
    actor: actorV,
    storefrontId: v.id("storefronts"),
    targetKind: v.union(v.literal("product"), v.literal("sku")),
    productId: v.optional(v.id("products")),
    skuId: v.optional(v.id("skus")),
    decision: v.union(overrideDecisionV, v.null()),
  },
  handler: async (ctx, args) => {
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) refuse("not_found", "Storefront not found.");
    const client = await ctx.db.get(storefront.clientId);
    if (!client) refuse("not_found", "Client not found.");

    const clientsById = new Map<Id<"clients">, Doc<"clients">>([
      [client._id, client],
    ]);
    const thsStorefrontId = await resolveThsStorefrontId(ctx, storefront);

    if (args.targetKind === "product") {
      const productId = args.productId;
      if (!productId) {
        refuse(
          "invalid_target",
          "Product ID is required for a product catalog override.",
        );
      }
      const product = await ctx.db.get(productId);
      if (!product) refuse("not_found", "Product not found.");

      const existing = await ctx.db
        .query("clientCatalogOverrides")
        .withIndex("by_client_product", (q) =>
          q.eq("clientId", client._id).eq("productId", productId),
        )
        .unique();

      if (args.decision === null) {
        if (existing) await ctx.db.delete(existing._id);
      } else if (existing) {
        await ctx.db.patch(existing._id, {
          decision: args.decision,
          updatedAt: Date.now(),
          updatedBy: args.actor.userId,
        });
      } else {
        await ctx.db.insert("clientCatalogOverrides", {
          clientId: client._id,
          targetKind: "product",
          productId,
          decision: args.decision,
          updatedAt: Date.now(),
          updatedBy: args.actor.userId,
        });
      }

      const skus = await ctx.db
        .query("skus")
        .withIndex("by_product", (q) => q.eq("productId", productId))
        .take(1024);
      for (const sku of skus) {
        await syncListingsForSku(ctx, sku._id, {
          storefronts: [storefront],
          clientsById,
          thsStorefrontId,
          skipProductSync: true,
        });
      }
      await syncStorefrontProduct(ctx, storefront, productId);
      return {
        kind: "saved" as const,
        decision: args.decision,
        syncedSkus: skus.length,
      };
    }

    const skuId = args.skuId;
    if (!skuId) {
      refuse(
        "invalid_target",
        "SKU ID is required for a SKU catalog override.",
      );
    }
    const sku = await ctx.db.get(skuId);
    if (!sku) refuse("not_found", "SKU not found.");

    const existing = await ctx.db
      .query("clientCatalogOverrides")
      .withIndex("by_client_sku", (q) =>
        q.eq("clientId", client._id).eq("skuId", skuId),
      )
      .unique();

    if (args.decision === null) {
      if (existing) await ctx.db.delete(existing._id);
    } else if (existing) {
      await ctx.db.patch(existing._id, {
        decision: args.decision,
        updatedAt: Date.now(),
        updatedBy: args.actor.userId,
      });
    } else {
      await ctx.db.insert("clientCatalogOverrides", {
        clientId: client._id,
        targetKind: "sku",
        skuId,
        decision: args.decision,
        updatedAt: Date.now(),
        updatedBy: args.actor.userId,
      });
    }

    await syncListingsForSku(ctx, sku._id, {
      storefronts: [storefront],
      clientsById,
      thsStorefrontId,
    });
    return {
      kind: "saved" as const,
      decision: args.decision,
      syncedSkus: 1,
    };
  },
});

export const setPricingRule = internalMutation({
  args: {
    actor: actorV,
    storefrontId: v.id("storefronts"),
    pricingRule: pricingRuleV,
  },
  handler: async (ctx, args) => {
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) refuse("not_found", "Storefront not found.");
    const client = await ctx.db.get(storefront.clientId);
    if (!client) refuse("not_found", "Client not found.");

    const validated = validatePricingRule(args.pricingRule);
    if (!validated.ok) {
      refuse(validated.code, validated.message);
    }

    await ctx.db.patch(client._id, { pricingRule: validated.rule });
    const generation = await scheduleStorefrontConvergence(ctx, storefront._id);
    return { kind: "saved" as const, pricingRule: validated.rule, generation };
  },
});

export const setSkuPriceOverride = internalMutation({
  args: {
    actor: actorV,
    storefrontId: v.id("storefronts"),
    skuId: v.id("skus"),
    retailPrice: v.optional(v.union(v.number(), v.null())),
    wholesalePrice: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const [storefront, sku] = await Promise.all([
      ctx.db.get(args.storefrontId),
      ctx.db.get(args.skuId),
    ]);
    if (!storefront) refuse("not_found", "Storefront not found.");
    if (!sku) refuse("not_found", "SKU not found.");
    const client = await ctx.db.get(storefront.clientId);
    if (!client) refuse("not_found", "Client not found.");

    if (args.wholesalePrice !== undefined) {
      const existingWholesale = await ctx.db
        .query("wholesalePrices")
        .withIndex("by_client_sku", (q) =>
          q.eq("clientId", client._id).eq("skuId", sku._id),
        )
        .unique();
      if (args.wholesalePrice === null) {
        if (existingWholesale) await ctx.db.delete(existingWholesale._id);
      } else {
        const unitPrice = requireMoney(args.wholesalePrice, "Wholesale price");
        if (existingWholesale) {
          await ctx.db.patch(existingWholesale._id, { unitPrice });
        } else {
          await ctx.db.insert("wholesalePrices", {
            clientId: client._id,
            skuId: sku._id,
            unitPrice,
          });
        }
      }
    }

    const clientsById = new Map<Id<"clients">, Doc<"clients">>([
      [client._id, client],
    ]);
    const thsStorefrontId = await resolveThsStorefrontId(ctx, storefront);

    if (typeof args.retailPrice === "number") {
      const retailPrice = requireMoney(args.retailPrice, "Retail price");
      await writeListing(ctx, { storefront, sku, retailPrice });
      if (storefront.slug === "ths") {
        await syncListingsForSku(ctx, sku._id);
      }
    } else if (args.retailPrice === null) {
      const existingListing = await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", storefront._id).eq("skuId", sku._id),
        )
        .unique();
      if (existingListing) {
        await writeListing(ctx, {
          storefront,
          sku,
          retailPrice: 0,
          clearManualRetailPrice: true,
        });
      } else {
        await syncListingsForSku(ctx, sku._id, {
          storefronts: [storefront],
          clientsById,
          thsStorefrontId,
        });
      }
      if (storefront.slug === "ths") {
        await syncListingsForSku(ctx, sku._id);
      }
    } else {
      await syncListingsForSku(ctx, sku._id, {
        storefronts: [storefront],
        clientsById,
        thsStorefrontId,
      });
    }

    const [listing, wholesale] = await Promise.all([
      ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", storefront._id).eq("skuId", sku._id),
        )
        .unique(),
      ctx.db
        .query("wholesalePrices")
        .withIndex("by_client_sku", (q) =>
          q.eq("clientId", client._id).eq("skuId", sku._id),
        )
        .unique(),
    ]);

    return {
      kind: "saved" as const,
      retailPrice: listing?.retailPrice ?? null,
      manualRetailPrice: listing?.manualRetailPrice ?? null,
      wholesalePrice: wholesale?.unitPrice ?? null,
      priceSource: listing?.priceSource ?? null,
      listed: listing?.active ?? false,
    };
  },
});

export const directory = staffQuery({
  args: {},
  handler: async (ctx) => {
    const storefronts = await ctx.db.query("storefronts").take(128);
    const rows = await Promise.all(
      storefronts.map(async (storefront) => {
        const client = await ctx.db.get(storefront.clientId);
        return {
          _id: storefront._id,
          slug: storefront.slug,
          name: storefront.name,
          status: storefront.status,
          paymentNote: storefront.paymentNote ?? null,
          activeProductCount: storefront.activeProductCount ?? 0,
          inStockProductCount: storefront.inStockProductCount ?? 0,
          activeListingCount: storefront.activeListingCount ?? 0,
          inStockListingCount: storefront.inStockListingCount ?? 0,
          convergenceGeneration: storefront.convergenceGeneration ?? 0,
          convergenceState: storefront.convergenceState ?? ("idle" as const),
          catalogRule: client?.catalogRule ?? ({ kind: "all" } as const),
          pricingRule: client?.pricingRule ?? ({ kind: "manual" } as const),
          client: client
            ? {
                _id: client._id,
                slug: client.slug,
                name: client.name,
                status: client.status,
                contactEmail: client.contactEmail ?? null,
                listsOtc: client.listsOtc,
                listsProviderOnly: client.listsProviderOnly,
                packingSlipName: client.packingSlipName ?? null,
                hideSupplierIdentity: client.hideSupplierIdentity,
              }
            : null,
        };
      }),
    );
    return rows.sort((a, b) => {
      if (a.slug === "ths") return -1;
      if (b.slug === "ths") return 1;
      return a.name.localeCompare(b.name);
    });
  },
});

export const detail = staffQuery({
  args: { storefrontId: v.id("storefronts") },
  handler: async (ctx, args) => {
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) return null;

    const client = await ctx.db.get(storefront.clientId);
    const [
      overrides,
      brands,
      categories,
      storefrontBrandFacets,
      storefrontCategoryFacets,
    ] = await Promise.all([
      client
        ? ctx.db
            .query("clientCatalogOverrides")
            .withIndex("by_client", (q) => q.eq("clientId", client._id))
            .collect()
        : Promise.resolve([]),
      ctx.db.query("brands").take(500),
      ctx.db.query("categories").take(1000),
      ctx.db
        .query("storefrontFacets")
        .withIndex("by_storefront_kind", (q) =>
          q.eq("storefrontId", storefront._id).eq("kind", "brand"),
        )
        .take(500),
      ctx.db
        .query("storefrontFacets")
        .withIndex("by_storefront_kind", (q) =>
          q.eq("storefrontId", storefront._id).eq("kind", "category"),
        )
        .take(500),
    ]);

    const brandMap = new Map<
      string,
      { slug: string; title: string; productCount: number }
    >();
    for (const brand of brands) {
      brandMap.set(brand.slug, {
        slug: brand.slug,
        title: brand.title,
        productCount: brand.groupedProductCount ?? brand.productCount,
      });
    }
    for (const facet of storefrontBrandFacets) {
      if (!brandMap.has(facet.slug)) {
        brandMap.set(facet.slug, {
          slug: facet.slug,
          title: facet.title,
          productCount: facet.productCount,
        });
      }
    }
    const brandOptions = [...brandMap.values()].sort((a, b) =>
      a.title.localeCompare(b.title),
    );

    const categoryTitles = new Map(categories.map((c) => [c._id, c.title]));
    const categoryOptions = categories
      .map((category) => ({
        slug: category.slug,
        title: category.title,
        parent: category.parentId
          ? (categoryTitles.get(category.parentId) ?? null)
          : null,
        productCount: category.groupedProductCount ?? category.productCount,
      }))
      .sort((a, b) => a.title.localeCompare(b.title));

    const overrideCounts = {
      total: overrides.length,
      productInclude: overrides.filter(
        (o) => o.targetKind === "product" && o.decision === "include",
      ).length,
      productExclude: overrides.filter(
        (o) => o.targetKind === "product" && o.decision === "exclude",
      ).length,
      skuInclude: overrides.filter(
        (o) => o.targetKind === "sku" && o.decision === "include",
      ).length,
      skuExclude: overrides.filter(
        (o) => o.targetKind === "sku" && o.decision === "exclude",
      ).length,
    };

    return {
      storefront: {
        _id: storefront._id,
        slug: storefront.slug,
        name: storefront.name,
        status: storefront.status,
        paymentNote: storefront.paymentNote ?? null,
        convergenceGeneration: storefront.convergenceGeneration ?? 0,
        convergenceState: storefront.convergenceState ?? ("idle" as const),
      },
      client: client
        ? {
            _id: client._id,
            slug: client.slug,
            name: client.name,
            status: client.status,
            contactEmail: client.contactEmail ?? null,
            listsOtc: client.listsOtc,
            listsProviderOnly: client.listsProviderOnly,
            packingSlipName: client.packingSlipName ?? null,
            hideSupplierIdentity: client.hideSupplierIdentity,
            catalogRule: client.catalogRule ?? ({ kind: "all" } as const),
            pricingRule: client.pricingRule ?? ({ kind: "manual" } as const),
          }
        : null,
      counts: {
        activeProductCount: storefront.activeProductCount ?? 0,
        inStockProductCount: storefront.inStockProductCount ?? 0,
        activeListingCount: storefront.activeListingCount ?? 0,
        inStockListingCount: storefront.inStockListingCount ?? 0,
        brandCount: storefrontBrandFacets.filter((f) => f.productCount > 0)
          .length,
        categoryCount: storefrontCategoryFacets.filter(
          (f) => f.productCount > 0,
        ).length,
      },
      overrideCounts,
      brandOptions,
      categoryOptions,
    };
  },
});

const offerFilterV = v.union(
  v.literal("all"),
  v.literal("offered"),
  v.literal("not_offered"),
  v.literal("overridden"),
);

export const catalogSelectionPage = staffQuery({
  args: {
    storefrontId: v.id("storefronts"),
    search: v.optional(v.string()),
    brand: v.optional(v.string()),
    category: v.optional(v.string()),
    distribution: v.optional(distributionClass),
    offer: v.optional(offerFilterV),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const empty = { page: [], isDone: true, continueCursor: "" };
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) return empty;
    const client = await ctx.db.get(storefront.clientId);
    if (!client) return empty;

    const search = args.search?.trim() ?? "";
    const filterBrandSlug = args.brand?.trim().toLowerCase() ?? "";
    const filterCategorySlug = args.category?.trim().toLowerCase() ?? "";
    const offerFilter = args.offer ?? "all";

    let categoryId: Id<"categories"> | null = null;
    if (filterCategorySlug !== "") {
      const category = await ctx.db
        .query("categories")
        .withIndex("by_slug", (q) => q.eq("slug", filterCategorySlug))
        .unique();
      if (!category) return empty;
      categoryId = category._id;
    }

    const overrides = await ctx.db
      .query("clientCatalogOverrides")
      .withIndex("by_client", (q) => q.eq("clientId", client._id))
      .collect();
    const productOverrides = new Map<Id<"products">, OverrideDecision>();
    const skuOverrides = new Map<Id<"skus">, OverrideDecision>();
    for (const row of overrides) {
      if (row.targetKind === "product" && row.productId) {
        productOverrides.set(row.productId, row.decision);
      } else if (row.targetKind === "sku" && row.skuId) {
        skuOverrides.set(row.skuId, row.decision);
      }
    }

    let candidates: PaginationResult<Doc<"products"> | null>;
    let usedCategoryDriver = false;
    const catalogRule = client.catalogRule ?? { kind: "all" as const };

    if (search !== "") {
      candidates = await ctx.db
        .query("products")
        .withSearchIndex("search_title", (q) => q.search("title", search))
        .paginate(args.paginationOpts);
    } else if (
      offerFilter === "overridden" ||
      (offerFilter === "offered" && catalogRule.kind === "curated")
    ) {
      const overridePage = await ctx.db
        .query("clientCatalogOverrides")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .paginate(args.paginationOpts);
      const products = await Promise.all(
        overridePage.page.map(async (row) => {
          if (row.targetKind === "product" && row.productId) {
            return await ctx.db.get(row.productId);
          }
          if (row.targetKind === "sku" && row.skuId) {
            const sku = await ctx.db.get(row.skuId);
            return sku?.productId ? await ctx.db.get(sku.productId) : null;
          }
          return null;
        }),
      );
      candidates = { ...overridePage, page: products };
    } else if (categoryId !== null) {
      usedCategoryDriver = true;
      const catPage = await ctx.db
        .query("productCategories")
        .withIndex("by_category_id_and_list_index", (q) =>
          q.eq("categoryId", categoryId),
        )
        .paginate(args.paginationOpts);
      candidates = {
        ...catPage,
        page: await Promise.all(
          catPage.page.map((row) => ctx.db.get(row.productId)),
        ),
      };
    } else if (filterBrandSlug !== "") {
      candidates = await ctx.db
        .query("products")
        .withIndex("by_status_brand_slug", (q) =>
          q.eq("status", "active").eq("brandSlug", filterBrandSlug),
        )
        .paginate(args.paginationOpts);
    } else {
      candidates = await ctx.db
        .query("products")
        .withIndex("by_status_title", (q) => q.eq("status", "active"))
        .paginate(args.paginationOpts);
    }

    const effectiveClient = {
      ...client,
      status:
        storefront.status === "active" && client.status === "active"
          ? ("active" as const)
          : ("paused" as const),
    };
    const needsCategoryCheck =
      catalogRule.kind === "filtered" && catalogRule.categorySlugs.length > 0;

    const seen = new Set<Id<"products">>();
    const rows = [];

    for (const product of candidates.page) {
      if (!product || seen.has(product._id)) continue;
      seen.add(product._id);
      if (product.status === "archived") continue;
      if (filterBrandSlug !== "" && product.brandSlug !== filterBrandSlug) {
        continue;
      }
      if (
        args.distribution !== undefined &&
        product.distributionClass !== args.distribution
      ) {
        continue;
      }
      if (categoryId !== null && !usedCategoryDriver) {
        const link = await ctx.db
          .query("productCategories")
          .withIndex("by_product_and_category", (q) =>
            q.eq("productId", product._id).eq("categoryId", categoryId),
          )
          .first();
        if (!link) continue;
      }

      const [rawSkus, productListings] = await Promise.all([
        ctx.db
          .query("skus")
          .withIndex("by_product", (q) => q.eq("productId", product._id))
          .take(256),
        ctx.db
          .query("storefrontListings")
          .withIndex("by_storefront_product", (q) =>
            q.eq("storefrontId", storefront._id).eq("productId", product._id),
          )
          .take(256),
      ]);

      const nonArchivedSkus = rawSkus.filter((s) => s.status !== "archived");
      const listingBySku = new Map(productListings.map((l) => [l.skuId, l]));
      const productOverride = productOverrides.get(product._id) ?? null;

      let offeredVariantCount = 0;
      let listedVariantCount = 0;
      let blockedCount = 0;
      let hasSkuOverrides = false;
      const prices: number[] = [];

      for (const sku of nonArchivedSkus) {
        const skuOverride = skuOverrides.get(sku._id) ?? null;
        if (skuOverride !== null) hasSkuOverrides = true;
        const skuCategories = needsCategoryCheck
          ? await categoriesForSku(ctx, sku._id)
          : [];
        const decision = evaluateClientOffer({
          client: effectiveClient,
          sku,
          skuBrandSlug: brandSlug(sku.brand),
          skuCategorySlugs: skuCategories.map((c) => c.slug),
          productOverride,
          skuOverride,
        });
        if (decision.offered) {
          offeredVariantCount += 1;
        } else if (
          decision.reason === "paused" ||
          decision.reason === "inactive_sku" ||
          decision.reason === "distribution_class"
        ) {
          blockedCount += 1;
        }
        const listing = listingBySku.get(sku._id);
        if (listing?.active) {
          listedVariantCount += 1;
          prices.push(listing.retailPrice);
        }
      }

      if (offerFilter === "offered" && offeredVariantCount === 0) continue;
      if (offerFilter === "not_offered" && offeredVariantCount > 0) continue;
      if (
        offerFilter === "overridden" &&
        productOverride === null &&
        !hasSkuOverrides
      ) {
        continue;
      }

      const activeSkuCount = nonArchivedSkus.filter(
        (s) => s.status === "active",
      ).length;
      const effectiveStatus: "offered" | "partial" | "not_offered" | "blocked" =
        offeredVariantCount > 0
          ? offeredVariantCount >= activeSkuCount && activeSkuCount > 0
            ? "offered"
            : "partial"
          : blockedCount > 0 && blockedCount === nonArchivedSkus.length
            ? "blocked"
            : "not_offered";

      rows.push({
        _id: product._id,
        title: product.title,
        slug: product.slug,
        brand: product.brand ?? null,
        distributionClass: product.distributionClass,
        status: product.status,
        imageUrl: product.imageUrl ?? null,
        variantCount: nonArchivedSkus.length,
        offeredVariantCount,
        listedVariantCount,
        minPrice: prices.length > 0 ? Math.min(...prices) : null,
        maxPrice: prices.length > 0 ? Math.max(...prices) : null,
        productOverride,
        hasSkuOverrides,
        effectiveStatus,
      });
    }

    return {
      ...candidates,
      page: rows,
    };
  },
});

export const productVariantsForSelection = staffQuery({
  args: {
    storefrontId: v.id("storefronts"),
    productId: v.id("products"),
  },
  handler: async (ctx, args) => {
    const [storefront, product] = await Promise.all([
      ctx.db.get(args.storefrontId),
      ctx.db.get(args.productId),
    ]);
    if (!storefront || !product) return [];
    const client = await ctx.db.get(storefront.clientId);
    if (!client) return [];

    const [thsStorefrontId, productOverrideRow, rawSkus] = await Promise.all([
      resolveThsStorefrontId(ctx, storefront),
      ctx.db
        .query("clientCatalogOverrides")
        .withIndex("by_client_product", (q) =>
          q.eq("clientId", client._id).eq("productId", product._id),
        )
        .unique(),
      ctx.db
        .query("skus")
        .withIndex("by_product", (q) => q.eq("productId", product._id))
        .take(1024),
    ]);

    const effectiveClient = {
      ...client,
      status:
        storefront.status === "active" && client.status === "active"
          ? ("active" as const)
          : ("paused" as const),
    };

    const skus = rawSkus
      .filter((sku) => sku.status !== "archived")
      .sort((a, b) => a.sku.localeCompare(b.sku));

    return await Promise.all(
      skus.map(async (sku) => {
        const [listing, wholesale, skuOverrideRow, categories, thsRetailPrice] =
          await Promise.all([
            ctx.db
              .query("storefrontListings")
              .withIndex("by_storefront_sku", (q) =>
                q.eq("storefrontId", storefront._id).eq("skuId", sku._id),
              )
              .unique(),
            ctx.db
              .query("wholesalePrices")
              .withIndex("by_client_sku", (q) =>
                q.eq("clientId", client._id).eq("skuId", sku._id),
              )
              .unique(),
            ctx.db
              .query("clientCatalogOverrides")
              .withIndex("by_client_sku", (q) =>
                q.eq("clientId", client._id).eq("skuId", sku._id),
              )
              .unique(),
            categoriesForSku(ctx, sku._id),
            loadThsRetailPriceForSku(ctx, sku, thsStorefrontId),
          ]);

        const decision = evaluateClientOffer({
          client: effectiveClient,
          sku,
          skuBrandSlug: brandSlug(sku.brand),
          skuCategorySlugs: categories.map((c) => c.slug),
          productOverride: productOverrideRow?.decision ?? null,
          skuOverride: skuOverrideRow?.decision ?? null,
        });

        return {
          skuId: sku._id,
          sku: sku.sku,
          variantLabel: sku.variantLabel ?? sku.sku,
          distributionClass: sku.distributionClass,
          status: sku.status,
          cost: sku.cost ?? null,
          thsRetailPrice,
          retailPrice: listing?.retailPrice ?? null,
          manualRetailPrice: listing?.manualRetailPrice ?? null,
          wholesalePrice: wholesale?.unitPrice ?? null,
          priceSource: listing?.priceSource ?? null,
          listed: listing?.active ?? false,
          offered: decision.offered,
          offerReason: decision.reason,
          skuOverride: skuOverrideRow?.decision ?? null,
        };
      }),
    );
  },
});

export const pricingPage = staffQuery({
  args: {
    storefrontId: v.id("storefronts"),
    search: v.optional(v.string()),
    onlyOverrides: v.optional(v.boolean()),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const empty = { page: [], isDone: true, continueCursor: "" };
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) return empty;
    const client = await ctx.db.get(storefront.clientId);
    if (!client) return empty;

    const thsStorefrontId = await resolveThsStorefrontId(ctx, storefront);
    const search = args.search?.trim() ?? "";

    const candidates =
      search !== ""
        ? await ctx.db
            .query("storefrontListings")
            .withSearchIndex("search_listings", (q) =>
              q.search("searchText", search).eq("storefrontId", storefront._id),
            )
            .paginate(args.paginationOpts)
        : await ctx.db
            .query("storefrontListings")
            .withIndex("by_storefront", (q) =>
              q.eq("storefrontId", storefront._id),
            )
            .paginate(args.paginationOpts);

    const rows = [];
    for (const listing of candidates.page) {
      const [sku, wholesale] = await Promise.all([
        ctx.db.get(listing.skuId),
        ctx.db
          .query("wholesalePrices")
          .withIndex("by_client_sku", (q) =>
            q.eq("clientId", client._id).eq("skuId", listing.skuId),
          )
          .unique(),
      ]);
      if (!sku || sku.status === "archived") continue;

      if (!listing.active) {
        const offer = await loadClientOfferDecision(ctx, client, sku, {
          brandSlug: listing.brandSlug,
          categories: listing.categories,
        });
        if (!(storefront.status === "active" && offer.offered)) {
          continue;
        }
      }

      const hasOverride =
        listing.manualRetailPrice !== undefined || wholesale !== null;
      if (args.onlyOverrides && !hasOverride) continue;

      const thsRetailPrice =
        storefront.slug === "ths"
          ? listing.retailPrice > 0
            ? listing.retailPrice
            : null
          : await loadThsRetailPriceForSku(ctx, sku, thsStorefrontId);

      rows.push({
        skuId: sku._id,
        sku: sku.sku,
        title: sku.title,
        variantLabel: sku.variantLabel ?? listing.variantLabel ?? null,
        cost: sku.cost ?? null,
        thsRetailPrice,
        retailPrice: listing.retailPrice,
        manualRetailPrice: listing.manualRetailPrice ?? null,
        wholesalePrice: wholesale?.unitPrice ?? null,
        priceSource: listing.priceSource ?? null,
        marginPercent: marginPercentOf(listing.retailPrice, sku.cost),
        listed: listing.active,
      });
    }

    return {
      ...candidates,
      page: rows,
    };
  },
});
