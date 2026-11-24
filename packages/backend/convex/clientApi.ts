import { v } from "convex/values";

import { packagingFromDescription } from "../catalog-packaging";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type QueryCtx,
} from "./_generated/server";
import { insertOrder, resolveItems } from "./fulfillment";
import { staffQuery } from "./lib/access";
import {
  clientApiScopeV,
  generateApiKey,
  generateWebhookSecret,
  signWebhookPayload,
  validateWebhookUrl,
  type ClientApiScope,
} from "./lib/clientApi";
import { resolveStorefrontPrice } from "./lib/clientCatalog";
import { actorV, refuse } from "./lib/command";
import { loadThsRetailPriceForSku } from "./lib/listings";
import { refreshOrder } from "./lib/orderFlow";

const LAST_USED_THROTTLE_MS = 5 * 60 * 1000;
const WEBHOOK_TIMEOUT_MS = 10_000;
const WEBHOOK_MAX_ATTEMPTS = 3;
const WEBHOOK_RETRY_BACKOFF_MS = [5_000, 30_000] as const;
const MAX_KEY_LABEL_LENGTH = 80;
const MAX_EXTERNAL_ORDER_ID_LENGTH = 120;
const SCAN_BATCH = 64;
const MAX_SCAN = 4000;
const MAX_GROUP_VARIANTS = 1024;
const THS_STOREFRONT_SLUG = "ths";

type ApiCatalogVariant = {
  skuId: Id<"skus">;
  sku: string;
  slug: string;
  label: string;
  gtin: string | null;
  retailPrice: number;
  wholesalePrice: number | null;
  imageUrl: string | null;
  packaging: string | null;
  inStock: boolean;
  available: number;
};

type ApiCatalogProduct = {
  productId: Id<"products"> | null;
  slug: string;
  title: string;
  brand: string | null;
  description: string | null;
  distributionClass: Doc<"skus">["distributionClass"];
  imageUrl: string | null;
  categories: Array<{ slug: string; title: string }>;
  inStock: boolean;
  variantCount: number;
  minRetailPrice: number;
  maxRetailPrice: number;
  variants: ApiCatalogVariant[];
};

type ApiCatalogSku = {
  skuId: Id<"skus">;
  productId: Id<"products"> | null;
  sku: string;
  slug: string;
  title: string;
  variantLabel: string | null;
  brand: string | null;
  distributionClass: Doc<"skus">["distributionClass"];
  gtin: string | null;
  retailPrice: number;
  wholesalePrice: number | null;
  imageUrl: string | null;
  categories: Array<{ slug: string; title: string }>;
  inStock: boolean;
  available: number;
};

type IndexCursor = { startIndex: number; skipAtStart: number };

function parseIndexCursor(cursor: string | null | undefined): IndexCursor {
  if (!cursor) return { startIndex: 0, skipAtStart: 0 };
  const match = /^idx:(\d+):(\d+)$/.exec(cursor);
  if (!match) {
    refuse("invalid_cursor", "Invalid pagination cursor.");
  }
  const startIndex = Number(match[1]);
  const skipAtStart = Number(match[2]);
  if (!Number.isSafeInteger(startIndex) || !Number.isSafeInteger(skipAtStart)) {
    refuse("invalid_cursor", "Invalid pagination cursor.");
  }
  return { startIndex, skipAtStart };
}

function formatIndexCursor(listIndex: number, offsetAtIndex: number): string {
  return `idx:${listIndex}:${offsetAtIndex}`;
}

function clampLimit(
  raw: number | undefined,
  fallback: number,
  max: number,
): number {
  if (raw === undefined || !Number.isFinite(raw)) return fallback;
  return Math.min(Math.max(Math.trunc(raw), 1), max);
}

async function loadActiveConnection(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
): Promise<{ storefront: Doc<"storefronts">; client: Doc<"clients"> } | null> {
  const storefront = await ctx.db.get(storefrontId);
  if (!storefront || storefront.status !== "active") return null;
  const client = await ctx.db.get(storefront.clientId);
  if (!client || client.status !== "active") return null;
  return { storefront, client };
}

function makeWholesaleResolver(
  ctx: QueryCtx,
  storefront: Doc<"storefronts">,
  client: Doc<"clients">,
) {
  let thsLoaded = false;
  let thsStorefrontId: Id<"storefronts"> | null = null;

  async function getThsStorefrontId(): Promise<Id<"storefronts"> | null> {
    if (thsLoaded) return thsStorefrontId;
    if (storefront.slug === THS_STOREFRONT_SLUG) {
      thsStorefrontId = storefront._id;
    } else {
      const ths = await ctx.db
        .query("storefronts")
        .withIndex("by_slug", (q) => q.eq("slug", THS_STOREFRONT_SLUG))
        .unique();
      thsStorefrontId = ths?._id ?? null;
    }
    thsLoaded = true;
    return thsStorefrontId;
  }

  return async function resolveWholesale(
    skuDoc: Doc<"skus"> | null,
    skuId: Id<"skus">,
  ): Promise<number | null> {
    const explicit = await ctx.db
      .query("wholesalePrices")
      .withIndex("by_client_sku", (q) =>
        q.eq("clientId", client._id).eq("skuId", skuId),
      )
      .unique();
    if (explicit) return explicit.unitPrice;
    if (!skuDoc || !client.pricingRule || client.pricingRule.kind === "manual") {
      return null;
    }
    const needsThsRetail =
      client.pricingRule.kind === "retail_discount" ||
      client.pricingRule.kind === "match_ths_retail";
    const thsRetailPrice = needsThsRetail
      ? await loadThsRetailPriceForSku(ctx, skuDoc, await getThsStorefrontId())
      : null;
    const computed = resolveStorefrontPrice({
      pricingRule: client.pricingRule,
      cost: skuDoc.cost,
      thsRetailPrice,
    });
    return computed.price > 0 ? computed.price : null;
  };
}

async function buildApiVariant(
  ctx: QueryCtx,
  listing: Doc<"storefrontListings">,
  resolveWholesale: (
    skuDoc: Doc<"skus"> | null,
    skuId: Id<"skus">,
  ) => Promise<number | null>,
): Promise<{ variant: ApiCatalogVariant; skuDoc: Doc<"skus"> | null }> {
  const skuDoc = await ctx.db.get(listing.skuId);
  const wholesalePrice = await resolveWholesale(skuDoc, listing.skuId);
  const label =
    listing.variantLabel?.trim() ||
    skuDoc?.variantLabel?.trim() ||
    listing.sku;
  return {
    skuDoc,
    variant: {
      skuId: listing.skuId,
      sku: listing.sku,
      slug: listing.slug,
      label,
      gtin: skuDoc?.gtin ?? null,
      retailPrice: listing.retailPrice,
      wholesalePrice,
      imageUrl: listing.imageUrl ?? skuDoc?.photo?.url ?? skuDoc?.imageUrl ?? null,
      packaging: packagingFromDescription(skuDoc?.description ?? null),
      inStock: listing.inStock,
      available: listing.available,
    },
  };
}

async function hydrateStorefrontProduct(
  ctx: QueryCtx,
  storefront: Doc<"storefronts">,
  sp: Doc<"storefrontProducts">,
  resolveWholesale: (
    skuDoc: Doc<"skus"> | null,
    skuId: Id<"skus">,
  ) => Promise<number | null>,
): Promise<ApiCatalogProduct | null> {
  const [productDoc, rawListings] = await Promise.all([
    ctx.db.get(sp.productId),
    ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_product", (q) =>
        q.eq("storefrontId", storefront._id).eq("productId", sp.productId),
      )
      .take(MAX_GROUP_VARIANTS),
  ]);
  const activeListings = rawListings.filter((listing) => listing.active);
  if (activeListings.length === 0) return null;

  const built = await Promise.all(
    activeListings.map((listing) =>
      buildApiVariant(ctx, listing, resolveWholesale),
    ),
  );
  const variants = built
    .map((entry) => entry.variant)
    .sort((a, b) => {
      const byLabel = a.label.localeCompare(b.label, undefined, {
        numeric: true,
      });
      if (byLabel !== 0) return byLabel;
      if (a.retailPrice !== b.retailPrice) return a.retailPrice - b.retailPrice;
      return a.sku.localeCompare(b.sku);
    });

  const prices = variants.map((variant) => variant.retailPrice);
  const defaultEntry =
    built.find((entry) => entry.variant.skuId === sp.defaultSkuId) ?? built[0]!;
  const description =
    variants.length === 1
      ? (built[0]?.skuDoc?.description ?? productDoc?.description ?? null)
      : (productDoc?.description ?? defaultEntry.skuDoc?.description ?? null);

  return {
    productId: sp.productId,
    slug: sp.slug,
    title: sp.title,
    brand: sp.brand ?? null,
    description,
    distributionClass: sp.distributionClass,
    imageUrl: sp.imageUrl ?? variants[0]?.imageUrl ?? null,
    categories: sp.categories,
    inStock: variants.some((variant) => variant.inStock),
    variantCount: variants.length,
    minRetailPrice: Math.min(...prices),
    maxRetailPrice: Math.max(...prices),
    variants,
  };
}

async function hydrateListingAsProduct(
  ctx: QueryCtx,
  listing: Doc<"storefrontListings">,
  resolveWholesale: (
    skuDoc: Doc<"skus"> | null,
    skuId: Id<"skus">,
  ) => Promise<number | null>,
): Promise<ApiCatalogProduct> {
  const { variant, skuDoc } = await buildApiVariant(
    ctx,
    listing,
    resolveWholesale,
  );
  return {
    productId: listing.productId ?? null,
    slug: listing.slug,
    title: listing.title,
    brand: listing.brand ?? null,
    description: skuDoc?.description ?? null,
    distributionClass: listing.distributionClass,
    imageUrl: variant.imageUrl,
    categories: listing.categories,
    inStock: listing.inStock,
    variantCount: 1,
    minRetailPrice: listing.retailPrice,
    maxRetailPrice: listing.retailPrice,
    variants: [variant],
  };
}

async function hydrateListingAsSku(
  ctx: QueryCtx,
  listing: Doc<"storefrontListings">,
  resolveWholesale: (
    skuDoc: Doc<"skus"> | null,
    skuId: Id<"skus">,
  ) => Promise<number | null>,
): Promise<ApiCatalogSku> {
  const skuDoc = await ctx.db.get(listing.skuId);
  const wholesalePrice = await resolveWholesale(skuDoc, listing.skuId);
  return {
    skuId: listing.skuId,
    productId: listing.productId ?? null,
    sku: listing.sku,
    slug: listing.slug,
    title: listing.title,
    variantLabel: listing.variantLabel ?? skuDoc?.variantLabel ?? null,
    brand: listing.brand ?? null,
    distributionClass: listing.distributionClass,
    gtin: skuDoc?.gtin ?? null,
    retailPrice: listing.retailPrice,
    wholesalePrice,
    imageUrl: listing.imageUrl ?? skuDoc?.photo?.url ?? skuDoc?.imageUrl ?? null,
    categories: listing.categories,
    inStock: listing.inStock,
    available: listing.available,
  };
}

function matchesFacetFilters(
  row: {
    active: boolean;
    brandSlug: string;
    categories: Array<{ slug: string; title: string }>;
  },
  brand: string | undefined,
  category: string | undefined,
): boolean {
  if (!row.active) return false;
  if (brand && row.brandSlug !== brand) return false;
  if (
    category &&
    !row.categories.some((entry) => entry.slug === category)
  ) {
    return false;
  }
  return true;
}

async function scanIndexedRows<
  T extends {
    listIndex: number;
    active: boolean;
    brandSlug: string;
    categories: Array<{ slug: string; title: string }>;
  },
>(
  fetchBatch: (fromListIndex: number) => Promise<T[]>,
  limit: number,
  cursor: IndexCursor,
  brand: string | undefined,
  category: string | undefined,
): Promise<{ rows: T[]; continueCursor: string | null; isDone: boolean }> {
  const collected: T[] = [];
  let scanIndex = cursor.startIndex;
  let skippedAtStart = 0;
  let reads = 0;
  let continueCursor: string | null = null;
  let hasMore = false;

  while (reads < MAX_SCAN) {
    const batch = await fetchBatch(scanIndex);
    if (batch.length === 0) break;
    reads += batch.length;

    let currentListIndex = -1;
    let countAtCurrentIndex = 0;

    for (const row of batch) {
      if (row.listIndex !== currentListIndex) {
        currentListIndex = row.listIndex;
        countAtCurrentIndex = 0;
      }
      const offsetInIndex = countAtCurrentIndex;
      countAtCurrentIndex += 1;

      if (
        row.listIndex === cursor.startIndex &&
        skippedAtStart < cursor.skipAtStart
      ) {
        skippedAtStart += 1;
        continue;
      }

      if (!matchesFacetFilters(row, brand, category)) continue;

      if (collected.length < limit) {
        collected.push(row);
      } else {
        continueCursor = formatIndexCursor(row.listIndex, offsetInIndex);
        hasMore = true;
        break;
      }
    }

    if (hasMore || batch.length < SCAN_BATCH) break;
    const last = batch[batch.length - 1]!;
    if (last.listIndex < scanIndex) break;
    if (last.listIndex === scanIndex) {
      // Degenerate fixture with >= SCAN_BATCH rows sharing one listIndex.
      scanIndex += 1;
    } else {
      scanIndex = last.listIndex + 1;
    }
  }

  return {
    rows: collected,
    continueCursor: hasMore ? continueCursor : null,
    isDone: !hasMore,
  };
}

export const createKey = internalMutation({
  args: {
    actor: actorV,
    storefrontId: v.id("storefronts"),
    label: v.string(),
    scopes: v.array(clientApiScopeV),
  },
  handler: async (ctx, args) => {
    const label = args.label.trim();
    if (!label || label.length > MAX_KEY_LABEL_LENGTH) {
      refuse(
        "invalid_label",
        `Key label must be between 1 and ${MAX_KEY_LABEL_LENGTH} characters.`,
      );
    }

    const uniqueScopes: ClientApiScope[] = [];
    for (const scope of args.scopes) {
      if (!uniqueScopes.includes(scope)) uniqueScopes.push(scope);
    }
    if (uniqueScopes.length === 0) {
      refuse("invalid_scopes", "Select at least one API scope.");
    }

    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) {
      refuse("not_found", "Storefront not found.");
    }

    const generated = await generateApiKey();
    const createdAt = Date.now();
    const keyId = await ctx.db.insert("clientApiKeys", {
      storefrontId: storefront._id,
      clientId: storefront.clientId,
      label,
      prefix: generated.prefix,
      keyHash: generated.keyHash,
      scopes: uniqueScopes,
      createdAt,
      createdBy: args.actor.userId,
    });

    return {
      keyId,
      label,
      prefix: generated.prefix,
      scopes: uniqueScopes,
      createdAt,
      rawKey: generated.rawKey,
    };
  },
});

export const revokeKey = internalMutation({
  args: {
    actor: actorV,
    keyId: v.id("clientApiKeys"),
    storefrontId: v.optional(v.id("storefronts")),
  },
  handler: async (ctx, args) => {
    const key = await ctx.db.get(args.keyId);
    if (!key) {
      refuse("not_found", "API key not found.");
    }
    if (args.storefrontId && key.storefrontId !== args.storefrontId) {
      refuse("not_found", "API key not found for this storefront.");
    }
    if (key.revokedAt !== undefined) {
      return {
        keyId: key._id,
        revokedAt: key.revokedAt,
        alreadyRevoked: true as const,
      };
    }
    const revokedAt = Date.now();
    await ctx.db.patch(key._id, { revokedAt });
    return {
      keyId: key._id,
      revokedAt,
      alreadyRevoked: false as const,
    };
  },
});

export const updateWebhook = internalMutation({
  args: {
    actor: actorV,
    storefrontId: v.id("storefronts"),
    webhookUrl: v.union(v.string(), v.null()),
    webhookEnabled: v.boolean(),
    rotateSecret: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) {
      refuse("not_found", "Storefront not found.");
    }

    const trimmedUrl = args.webhookUrl?.trim() ?? "";
    let validatedUrl: string | null = null;
    if (trimmedUrl !== "") {
      const check = validateWebhookUrl(trimmedUrl);
      if (!check.ok) {
        refuse(check.code, check.message);
      }
      validatedUrl = check.url;
    }

    if (args.webhookEnabled && validatedUrl === null) {
      refuse(
        "webhook_url_required",
        "Enter an HTTPS webhook URL before enabling webhooks.",
      );
    }

    const shouldGenerateSecret =
      args.rotateSecret === true ||
      (!storefront.webhookSecret && validatedUrl !== null);
    const generatedSecret = shouldGenerateSecret
      ? generateWebhookSecret()
      : null;

    await ctx.db.patch(storefront._id, {
      webhookUrl: validatedUrl ?? undefined,
      webhookEnabled: args.webhookEnabled,
      ...(generatedSecret !== null ? { webhookSecret: generatedSecret } : {}),
    });

    return {
      webhookUrl: validatedUrl,
      webhookEnabled: args.webhookEnabled,
      webhookSecret: generatedSecret,
    };
  },
});

export const connectionInfo = staffQuery({
  args: { storefrontId: v.id("storefronts") },
  handler: async (ctx, args) => {
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront) return null;

    const [rawKeys, rawDeliveries] = await Promise.all([
      ctx.db
        .query("clientApiKeys")
        .withIndex("by_storefront", (q) => q.eq("storefrontId", storefront._id))
        .collect(),
      ctx.db
        .query("clientWebhookDeliveries")
        .withIndex("by_storefront_created", (q) =>
          q.eq("storefrontId", storefront._id),
        )
        .order("desc")
        .take(25),
    ]);

    const keys = rawKeys
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((key) => ({
        _id: key._id,
        label: key.label,
        prefix: key.prefix,
        scopes: key.scopes,
        createdAt: key.createdAt,
        createdBy: key.createdBy,
        lastUsedAt: key.lastUsedAt ?? null,
        revokedAt: key.revokedAt ?? null,
      }));

    const deliveries = rawDeliveries.map((delivery) => ({
      _id: delivery._id,
      orderId: delivery.orderId,
      event: delivery.event,
      url: delivery.url,
      state: delivery.state,
      attempts: delivery.attempts,
      lastStatus: delivery.lastStatus ?? null,
      lastError: delivery.lastError ?? null,
      createdAt: delivery.createdAt,
      updatedAt: delivery.updatedAt,
    }));

    return {
      keys,
      webhook: {
        url: storefront.webhookUrl ?? null,
        enabled: storefront.webhookEnabled ?? false,
        hasSecret: Boolean(storefront.webhookSecret),
      },
      deliveries,
    };
  },
});

export const authenticate = internalMutation({
  args: {
    keyHash: v.string(),
    requiredScope: clientApiScopeV,
  },
  handler: async (ctx, args) => {
    const key = await ctx.db
      .query("clientApiKeys")
      .withIndex("by_key_hash", (q) => q.eq("keyHash", args.keyHash))
      .unique();
    if (!key || key.revokedAt !== undefined) {
      return {
        ok: false as const,
        status: 401 as const,
        code: "unauthorized" as const,
        message: "Invalid or revoked API key.",
      };
    }

    if (!key.scopes.includes(args.requiredScope)) {
      return {
        ok: false as const,
        status: 403 as const,
        code: "forbidden" as const,
        message: `API key lacks required scope ${args.requiredScope}.`,
      };
    }

    const [storefront, client] = await Promise.all([
      ctx.db.get(key.storefrontId),
      ctx.db.get(key.clientId),
    ]);
    if (
      !storefront ||
      storefront.status !== "active" ||
      !client ||
      client.status !== "active" ||
      storefront.clientId !== client._id
    ) {
      return {
        ok: false as const,
        status: 403 as const,
        code: "forbidden" as const,
        message: "Storefront or client connection is inactive.",
      };
    }

    const now = Date.now();
    if (
      key.lastUsedAt === undefined ||
      now - key.lastUsedAt >= LAST_USED_THROTTLE_MS
    ) {
      await ctx.db.patch(key._id, { lastUsedAt: now });
    }

    return {
      ok: true as const,
      keyId: key._id,
      storefrontId: storefront._id,
      storefrontSlug: storefront.slug,
      clientId: client._id,
      scopes: key.scopes,
    };
  },
});

export const catalogPage = internalQuery({
  args: {
    storefrontId: v.id("storefronts"),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
    brand: v.optional(v.string()),
    category: v.optional(v.string()),
    q: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const connection = await loadActiveConnection(ctx, args.storefrontId);
    if (!connection) {
      return {
        storefront: null,
        products: [] as ApiCatalogProduct[],
        continueCursor: null as string | null,
        isDone: true,
      };
    }

    const { storefront, client } = connection;
    const limit = clampLimit(args.limit, 24, 50);
    const brand = args.brand?.trim().toLowerCase() || undefined;
    const category = args.category?.trim().toLowerCase() || undefined;
    const search = args.q?.trim() || undefined;
    const resolveWholesale = makeWholesaleResolver(ctx, storefront, client);
    const grouped = (storefront.nextProductListIndex ?? 0) > 0;

    if (search) {
      if (grouped) {
        let page;
        try {
          page = await ctx.db
            .query("storefrontProducts")
            .withSearchIndex("search_products", (q) =>
              q
                .search("searchText", search)
                .eq("storefrontId", storefront._id)
                .eq("active", true),
            )
            .paginate({ numItems: limit, cursor: args.cursor ?? null });
        } catch {
          refuse("invalid_cursor", "Invalid pagination cursor.");
        }
        const matched = page.page.filter((row) =>
          matchesFacetFilters(row, brand, category),
        );
        const hydrated = await Promise.all(
          matched.map((sp) =>
            hydrateStorefrontProduct(ctx, storefront, sp, resolveWholesale),
          ),
        );
        return {
          storefront: storefront.slug,
          products: hydrated.filter(
            (item): item is ApiCatalogProduct => item !== null,
          ),
          continueCursor: page.isDone ? null : page.continueCursor,
          isDone: page.isDone,
        };
      }

      let page;
      try {
        page = await ctx.db
          .query("storefrontListings")
          .withSearchIndex("search_listings", (q) =>
            q
              .search("searchText", search)
              .eq("storefrontId", storefront._id)
              .eq("active", true),
          )
          .paginate({ numItems: limit, cursor: args.cursor ?? null });
      } catch {
        refuse("invalid_cursor", "Invalid pagination cursor.");
      }
      const matched = page.page.filter((row) =>
        matchesFacetFilters(row, brand, category),
      );
      const products = await Promise.all(
        matched.map((listing) =>
          hydrateListingAsProduct(ctx, listing, resolveWholesale),
        ),
      );
      return {
        storefront: storefront.slug,
        products,
        continueCursor: page.isDone ? null : page.continueCursor,
        isDone: page.isDone,
      };
    }

    const indexCursor = parseIndexCursor(args.cursor);

    if (grouped) {
      const scanned = await scanIndexedRows(
        (fromListIndex) =>
          brand
            ? ctx.db
                .query("storefrontProducts")
                .withIndex("by_storefront_brand_list_index", (q) =>
                  q
                    .eq("storefrontId", storefront._id)
                    .eq("brandSlug", brand)
                    .gte("listIndex", fromListIndex),
                )
                .take(SCAN_BATCH)
            : ctx.db
                .query("storefrontProducts")
                .withIndex("by_storefront_active_list_index", (q) =>
                  q
                    .eq("storefrontId", storefront._id)
                    .eq("active", true)
                    .gte("listIndex", fromListIndex),
                )
                .take(SCAN_BATCH),
        limit,
        indexCursor,
        brand,
        category,
      );
      const hydrated = await Promise.all(
        scanned.rows.map((sp) =>
          hydrateStorefrontProduct(ctx, storefront, sp, resolveWholesale),
        ),
      );
      return {
        storefront: storefront.slug,
        products: hydrated.filter(
          (item): item is ApiCatalogProduct => item !== null,
        ),
        continueCursor: scanned.continueCursor,
        isDone: scanned.isDone,
      };
    }

    const scanned = await scanIndexedRows(
      (fromListIndex) =>
        brand
          ? ctx.db
              .query("storefrontListings")
              .withIndex("by_storefront_and_brand_slug_and_list_index", (q) =>
                q
                  .eq("storefrontId", storefront._id)
                  .eq("brandSlug", brand)
                  .gte("listIndex", fromListIndex),
              )
              .take(SCAN_BATCH)
          : ctx.db
              .query("storefrontListings")
              .withIndex("by_storefront_and_active_and_list_index", (q) =>
                q
                  .eq("storefrontId", storefront._id)
                  .eq("active", true)
                  .gte("listIndex", fromListIndex),
              )
              .take(SCAN_BATCH),
      limit,
      indexCursor,
      brand,
      category,
    );
    const products = await Promise.all(
      scanned.rows.map((listing) =>
        hydrateListingAsProduct(ctx, listing, resolveWholesale),
      ),
    );
    return {
      storefront: storefront.slug,
      products,
      continueCursor: scanned.continueCursor,
      isDone: scanned.isDone,
    };
  },
});

export const catalogSkusPage = internalQuery({
  args: {
    storefrontId: v.id("storefronts"),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
    brand: v.optional(v.string()),
    category: v.optional(v.string()),
    q: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const connection = await loadActiveConnection(ctx, args.storefrontId);
    if (!connection) {
      return {
        storefront: null,
        skus: [] as ApiCatalogSku[],
        continueCursor: null as string | null,
        isDone: true,
      };
    }

    const { storefront, client } = connection;
    const limit = clampLimit(args.limit, 50, 100);
    const brand = args.brand?.trim().toLowerCase() || undefined;
    const category = args.category?.trim().toLowerCase() || undefined;
    const search = args.q?.trim() || undefined;
    const resolveWholesale = makeWholesaleResolver(ctx, storefront, client);

    if (search) {
      let page;
      try {
        page = await ctx.db
          .query("storefrontListings")
          .withSearchIndex("search_listings", (q) =>
            q
              .search("searchText", search)
              .eq("storefrontId", storefront._id)
              .eq("active", true),
          )
          .paginate({ numItems: limit, cursor: args.cursor ?? null });
      } catch {
        refuse("invalid_cursor", "Invalid pagination cursor.");
      }
      const matched = page.page.filter((row) =>
        matchesFacetFilters(row, brand, category),
      );
      const skus = await Promise.all(
        matched.map((listing) =>
          hydrateListingAsSku(ctx, listing, resolveWholesale),
        ),
      );
      return {
        storefront: storefront.slug,
        skus,
        continueCursor: page.isDone ? null : page.continueCursor,
        isDone: page.isDone,
      };
    }

    const indexCursor = parseIndexCursor(args.cursor);
    const scanned = await scanIndexedRows(
      (fromListIndex) =>
        brand
          ? ctx.db
              .query("storefrontListings")
              .withIndex("by_storefront_and_brand_slug_and_list_index", (q) =>
                q
                  .eq("storefrontId", storefront._id)
                  .eq("brandSlug", brand)
                  .gte("listIndex", fromListIndex),
              )
              .take(SCAN_BATCH)
          : ctx.db
              .query("storefrontListings")
              .withIndex("by_storefront_and_active_and_list_index", (q) =>
                q
                  .eq("storefrontId", storefront._id)
                  .eq("active", true)
                  .gte("listIndex", fromListIndex),
              )
              .take(SCAN_BATCH),
      limit,
      indexCursor,
      brand,
      category,
    );

    const skus = await Promise.all(
      scanned.rows.map((listing) =>
        hydrateListingAsSku(ctx, listing, resolveWholesale),
      ),
    );
    return {
      storefront: storefront.slug,
      skus,
      continueCursor: scanned.continueCursor,
      isDone: scanned.isDone,
    };
  },
});

export const catalogProduct = internalQuery({
  args: {
    storefrontId: v.id("storefronts"),
    slug: v.optional(v.string()),
    sku: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<ApiCatalogProduct | null> => {
    const connection = await loadActiveConnection(ctx, args.storefrontId);
    if (!connection) return null;
    const { storefront, client } = connection;
    const resolveWholesale = makeWholesaleResolver(ctx, storefront, client);

    const skuCode = args.sku?.trim() || undefined;
    if (skuCode) {
      let skuDoc = await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", skuCode))
        .unique();
      if (!skuDoc && skuCode.toUpperCase() !== skuCode) {
        skuDoc = await ctx.db
          .query("skus")
          .withIndex("by_sku", (q) => q.eq("sku", skuCode.toUpperCase()))
          .unique();
      }
      if (!skuDoc) return null;
      const listing = await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", storefront._id).eq("skuId", skuDoc._id),
        )
        .unique();
      if (!listing?.active) return null;
      if (listing.productId) {
        const sp = await ctx.db
          .query("storefrontProducts")
          .withIndex("by_storefront_product", (q) =>
            q
              .eq("storefrontId", storefront._id)
              .eq("productId", listing.productId!),
          )
          .unique();
        if (sp?.active) {
          return await hydrateStorefrontProduct(
            ctx,
            storefront,
            sp,
            resolveWholesale,
          );
        }
      }
      return await hydrateListingAsProduct(ctx, listing, resolveWholesale);
    }

    const slug = args.slug?.trim().toLowerCase() || undefined;
    if (!slug) return null;

    const sp = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_slug", (q) =>
        q.eq("storefrontId", storefront._id).eq("slug", slug),
      )
      .first();
    if (sp?.active) {
      return await hydrateStorefrontProduct(
        ctx,
        storefront,
        sp,
        resolveWholesale,
      );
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
        return await hydrateStorefrontProduct(
          ctx,
          storefront,
          parentSp,
          resolveWholesale,
        );
      }
    }

    return await hydrateListingAsProduct(ctx, listing, resolveWholesale);
  },
});

export const submitOrder = internalMutation({
  args: {
    storefrontId: v.id("storefronts"),
    externalOrderId: v.string(),
    shipTo: v.object({
      name: v.string(),
      address1: v.string(),
      address2: v.optional(v.string()),
      city: v.string(),
      state: v.string(),
      postcode: v.string(),
      country: v.optional(v.string()),
    }),
    items: v.array(
      v.object({
        sku: v.string(),
        quantity: v.number(),
        sellUnitPrice: v.optional(v.number()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const storefront = await ctx.db.get(args.storefrontId);
    if (!storefront || storefront.status !== "active") {
      refuse("forbidden", "Storefront connection is inactive.");
    }
    const client = await ctx.db.get(storefront.clientId);
    if (!client || client.status !== "active") {
      refuse("forbidden", "Client connection is inactive.");
    }

    const externalOrderId = args.externalOrderId.trim();
    if (!externalOrderId || externalOrderId.length > MAX_EXTERNAL_ORDER_ID_LENGTH) {
      refuse(
        "invalid_request",
        `externalOrderId must be between 1 and ${MAX_EXTERNAL_ORDER_ID_LENGTH} characters.`,
      );
    }

    const shipToName = args.shipTo.name.trim();
    const shipToAddress1 = args.shipTo.address1.trim();
    const shipToCity = args.shipTo.city.trim();
    const shipToState = args.shipTo.state.trim();
    const shipToPostcode = args.shipTo.postcode.trim();
    if (
      !shipToName ||
      !shipToAddress1 ||
      !shipToCity ||
      !shipToState ||
      !shipToPostcode
    ) {
      refuse(
        "invalid_request",
        "shipTo name, address1, city, state, and postcode are required.",
      );
    }

    const existing = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_storefront_external", (q) =>
        q
          .eq("storefrontId", storefront._id)
          .eq("externalOrderId", externalOrderId),
      )
      .unique();
    if (existing) {
      return {
        kind: "existing" as const,
        orderId: existing._id,
        externalOrderId: existing.externalOrderId,
        status: existing.status,
        wholesaleTotal: existing.wholesaleTotal,
        sellTotal: existing.sellTotal ?? existing.wholesaleTotal,
      };
    }

    const resolved = await resolveItems(ctx, storefront, client, args.items);
    if (!resolved.ok) {
      refuse(resolved.reason, resolved.detail);
    }

    const orderId = await insertOrder(ctx, {
      storefront,
      client,
      externalOrderId,
      shipTo: {
        shipToName,
        shipToAddress1,
        shipToAddress2: args.shipTo.address2?.trim() || undefined,
        shipToCity,
        shipToState,
        shipToPostcode,
        shipToCountry: args.shipTo.country?.trim() || "US",
      },
      channel: "api",
      rows: resolved.rows,
    });
    await refreshOrder(ctx, orderId);

    const created = await ctx.db.get(orderId);
    if (!created) throw new Error("Inserted fulfillment order vanished.");
    return {
      kind: "created" as const,
      orderId: created._id,
      externalOrderId: created.externalOrderId,
      status: created.status,
      wholesaleTotal: created.wholesaleTotal,
      sellTotal: created.sellTotal ?? created.wholesaleTotal,
    };
  },
});

export const getOrder = internalQuery({
  args: {
    storefrontId: v.id("storefronts"),
    externalOrderId: v.string(),
  },
  handler: async (ctx, args) => {
    const externalOrderId = args.externalOrderId.trim();
    if (!externalOrderId) return null;

    const order = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_storefront_external", (q) =>
        q
          .eq("storefrontId", args.storefrontId)
          .eq("externalOrderId", externalOrderId),
      )
      .unique();
    if (!order) return null;

    const [lines, shipments] = await Promise.all([
      ctx.db
        .query("fulfillmentLines")
        .withIndex("by_order", (q) => q.eq("orderId", order._id))
        .collect(),
      ctx.db
        .query("shipments")
        .withIndex("by_order", (q) => q.eq("orderId", order._id))
        .collect(),
    ]);
    const skus = await Promise.all(lines.map((line) => ctx.db.get(line.skuId)));

    return {
      orderId: order._id,
      externalOrderId: order.externalOrderId,
      status: order.status,
      paymentStatus: order.paymentStatus ?? "unpaid",
      wholesaleTotal: order.wholesaleTotal,
      sellTotal: order.sellTotal ?? null,
      createdAt: order._creationTime,
      paidAt: order.paidAt ?? null,
      dispatchedAt: order.dispatchedAt ?? null,
      cancelledAt: order.cancelledAt ?? null,
      shipTo: {
        name: order.shipToName,
        address1: order.shipToAddress1,
        address2: order.shipToAddress2 ?? null,
        city: order.shipToCity,
        state: order.shipToState,
        postcode: order.shipToPostcode,
        country: order.shipToCountry,
      },
      lines: lines.map((line, index) => ({
        skuId: line.skuId,
        sku: skus[index]?.sku ?? "unknown",
        title: skus[index]?.title ?? "Unknown SKU",
        quantity: line.quantity,
        wholesaleUnitPrice: line.wholesaleUnitPrice,
        sellUnitPrice: line.sellUnitPrice ?? null,
        shipQty: line.shipQty ?? 0,
        procureQty: line.procureQty ?? 0,
      })),
      shipments: shipments
        .filter((shipment) => !shipment.voided && shipment.state !== "voided")
        .map((shipment) => ({
          carrierCode: shipment.carrierCode ?? null,
          trackingNumber: shipment.trackingNumber ?? null,
          shipDate: shipment.shipDate ?? null,
        })),
    };
  },
});

export const loadDeliveryForSend = internalQuery({
  args: { deliveryId: v.id("clientWebhookDeliveries") },
  handler: async (ctx, args) => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (!delivery || delivery.state !== "pending") return null;
    const storefront = await ctx.db.get(delivery.storefrontId);
    return {
      delivery,
      secret: storefront?.webhookSecret ?? null,
    };
  },
});

export const recordDeliveryAttempt = internalMutation({
  args: {
    deliveryId: v.id("clientWebhookDeliveries"),
    ok: v.boolean(),
    status: v.optional(v.number()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const delivery = await ctx.db.get(args.deliveryId);
    if (!delivery || delivery.state !== "pending") {
      return { state: delivery?.state ?? ("missing" as const) };
    }
    const attempts = delivery.attempts + 1;
    const now = Date.now();
    if (args.ok) {
      await ctx.db.patch(delivery._id, {
        state: "delivered",
        attempts,
        lastStatus: args.status,
        lastError: undefined,
        updatedAt: now,
      });
      return { state: "delivered" as const };
    }

    const lastError = args.error?.slice(0, 500);
    if (attempts < WEBHOOK_MAX_ATTEMPTS) {
      const delayMs = WEBHOOK_RETRY_BACKOFF_MS[attempts - 1] ?? 30_000;
      await ctx.db.patch(delivery._id, {
        state: "pending",
        attempts,
        lastStatus: args.status,
        lastError,
        updatedAt: now,
      });
      await ctx.scheduler.runAfter(delayMs, internal.clientApi.deliverWebhook, {
        deliveryId: delivery._id,
      });
      return { state: "pending" as const };
    }

    await ctx.db.patch(delivery._id, {
      state: "failed",
      attempts,
      lastStatus: args.status,
      lastError,
      updatedAt: now,
    });
    return { state: "failed" as const };
  },
});

export const deliverWebhook = internalAction({
  args: { deliveryId: v.id("clientWebhookDeliveries") },
  handler: async (ctx, args) => {
    const loaded = await ctx.runQuery(
      internal.clientApi.loadDeliveryForSend,
      { deliveryId: args.deliveryId },
    );
    if (!loaded) return;

    if (!loaded.secret) {
      await ctx.runMutation(internal.clientApi.recordDeliveryAttempt, {
        deliveryId: args.deliveryId,
        ok: false,
        error: "Webhook signing secret is not configured.",
      });
      return;
    }

    const urlCheck = validateWebhookUrl(loaded.delivery.url);
    if (!urlCheck.ok) {
      await ctx.runMutation(internal.clientApi.recordDeliveryAttempt, {
        deliveryId: args.deliveryId,
        ok: false,
        error: urlCheck.message,
      });
      return;
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = await signWebhookPayload(
      loaded.secret,
      timestamp,
      loaded.delivery.payload,
    );

    try {
      const response = await fetch(urlCheck.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-ths-event": loaded.delivery.event,
          "x-ths-delivery": loaded.delivery._id,
          "x-ths-timestamp": String(timestamp),
          "x-ths-signature": signature,
        },
        body: loaded.delivery.payload,
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      });
      if (response.ok) {
        await ctx.runMutation(internal.clientApi.recordDeliveryAttempt, {
          deliveryId: args.deliveryId,
          ok: true,
          status: response.status,
        });
        return;
      }
      await ctx.runMutation(internal.clientApi.recordDeliveryAttempt, {
        deliveryId: args.deliveryId,
        ok: false,
        status: response.status,
        error: `Endpoint answered HTTP ${response.status}.`,
      });
    } catch (error) {
      await ctx.runMutation(internal.clientApi.recordDeliveryAttempt, {
        deliveryId: args.deliveryId,
        ok: false,
        error: error instanceof Error ? error.message : "Network error",
      });
    }
  },
});
