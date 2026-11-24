import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { verifyWebhookSignature } from "./lib/clientApi";
import { attachSkuToCategory, ensureCategory, syncListingsForSku, writeListing } from "./lib/listings";
import { ensureProductForSku, syncProduct } from "./lib/products";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const ACTOR = { userId: "user_staff", orgId: "org_admin" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-24T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function setupFixture() {
  const t = convexTest(schema, modules);
  const seeded = await t.run(async (ctx) => {
    const mainLocationId = await ctx.db.insert("locations", {
      code: "MAIN",
      name: "Main Warehouse",
      kind: "warehouse",
      isDefault: true,
    });

    const glovesCatId = await ensureCategory(ctx, {
      slug: "gloves",
      title: "Gloves",
      isRoot: true,
    });
    const masksCatId = await ensureCategory(ctx, {
      slug: "masks",
      title: "Masks",
      isRoot: true,
    });

    const thsClientId = await ctx.db.insert("clients", {
      slug: "ths",
      name: "Total Health Supply",
      status: "active",
      listsOtc: true,
      listsProviderOnly: true,
      hideSupplierIdentity: false,
      catalogRule: { kind: "all" },
      pricingRule: { kind: "manual" },
    });
    const thsStorefrontId = await ctx.db.insert("storefronts", {
      slug: "ths",
      name: "Total Health Supply",
      clientId: thsClientId,
      status: "active",
      activeListingCount: 0,
      inStockListingCount: 0,
      nextListIndex: 0,
      activeProductCount: 0,
      inStockProductCount: 0,
      nextProductListIndex: 0,
    });

    const alphaClientId = await ctx.db.insert("clients", {
      slug: "alpha-med",
      name: "Alpha Med",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: true,
      packingSlipName: "Alpha Med Supply",
      catalogRule: { kind: "filtered", brandSlugs: ["medline"], categorySlugs: [] },
      pricingRule: { kind: "retail_discount", discountPercent: 20 },
    });
    const alphaStorefrontId = await ctx.db.insert("storefronts", {
      slug: "alpha-med",
      name: "Alpha Med Store",
      clientId: alphaClientId,
      status: "active",
      activeListingCount: 0,
      inStockListingCount: 0,
      nextListIndex: 0,
      activeProductCount: 0,
      inStockProductCount: 0,
      nextProductListIndex: 0,
    });

    const betaClientId = await ctx.db.insert("clients", {
      slug: "beta-care",
      name: "Beta Care",
      status: "active",
      listsOtc: true,
      listsProviderOnly: true,
      hideSupplierIdentity: false,
      catalogRule: { kind: "all" },
      pricingRule: { kind: "manual" },
    });
    const betaStorefrontId = await ctx.db.insert("storefronts", {
      slug: "beta-care",
      name: "Beta Care Store",
      clientId: betaClientId,
      status: "active",
      activeListingCount: 0,
      inStockListingCount: 0,
      nextListIndex: 0,
      activeProductCount: 0,
      inStockProductCount: 0,
      nextProductListIndex: 0,
    });

    const gloveSmallId = await ctx.db.insert("skus", {
      sku: "GLV-S",
      title: "Nitrile Exam Gloves - Small",
      slug: "nitrile-exam-gloves-small",
      brand: "Medline",
      gtin: "00123456789012",
      description: "Box of 100 powder-free gloves",
      distributionClass: "otc",
      status: "active",
      cost: 4.25,
      qboItemId: "QBO-SECRET-1",
      weightOz: 12,
      wooRetailPrice: 20,
    });
    const gloveLargeId = await ctx.db.insert("skus", {
      sku: "GLV-L",
      title: "Nitrile Exam Gloves - Large",
      slug: "nitrile-exam-gloves-large",
      brand: "Medline",
      gtin: "00123456789013",
      description: "Box of 100 powder-free gloves",
      distributionClass: "otc",
      status: "active",
      cost: 4.5,
      qboItemId: "QBO-SECRET-2",
      weightOz: 12,
      wooRetailPrice: 25,
    });
    const maskId = await ctx.db.insert("skus", {
      sku: "MSK-PRO",
      title: "Surgical Mask Level 3",
      slug: "surgical-mask-level-3",
      brand: "OtherBrand",
      description: "Box of 50 surgical masks",
      distributionClass: "provider_only",
      status: "active",
      cost: 6.0,
      qboItemId: "QBO-SECRET-3",
      weightOz: 8,
      wooRetailPrice: 30,
    });

    await ctx.db.insert("inventoryLevels", {
      skuId: gloveSmallId,
      locationId: mainLocationId,
      onHand: 10,
      reserved: 0,
    });
    await ctx.db.insert("inventoryLevels", {
      skuId: gloveLargeId,
      locationId: mainLocationId,
      onHand: 5,
      reserved: 0,
    });
    await ctx.db.insert("inventoryLevels", {
      skuId: maskId,
      locationId: mainLocationId,
      onHand: 15,
      reserved: 0,
    });

    await attachSkuToCategory(ctx, gloveSmallId, glovesCatId);
    await attachSkuToCategory(ctx, gloveLargeId, glovesCatId);
    await attachSkuToCategory(ctx, maskId, masksCatId);

    const [gloveSmallDoc, gloveLargeDoc, maskDoc] = await Promise.all([
      ctx.db.get(gloveSmallId),
      ctx.db.get(gloveLargeId),
      ctx.db.get(maskId),
    ]);

    const glovesProduct = await ensureProductForSku(ctx, gloveSmallDoc!);
    await ctx.db.patch(gloveLargeId, {
      productId: glovesProduct._id,
      variantLabel: "Large",
    });
    await ctx.db.patch(gloveSmallId, { variantLabel: "Small" });
    await syncProduct(ctx, glovesProduct._id);

    const maskProduct = await ensureProductForSku(ctx, maskDoc!);
    await syncProduct(ctx, maskProduct._id);

    // Explicit wholesale override for GLV-S on Alpha; GLV-L falls back to Alpha's 20% discount rule (20.00).
    await ctx.db.insert("wholesalePrices", {
      clientId: alphaClientId,
      skuId: gloveSmallId,
      unitPrice: 11.5,
    });

    const [thsSf, alphaSf, betaSf] = await Promise.all([
      ctx.db.get(thsStorefrontId),
      ctx.db.get(alphaStorefrontId),
      ctx.db.get(betaStorefrontId),
    ]);
    const [freshSmall, freshLarge, freshMask] = await Promise.all([
      ctx.db.get(gloveSmallId),
      ctx.db.get(gloveLargeId),
      ctx.db.get(maskId),
    ]);

    await writeListing(ctx, { storefront: thsSf!, sku: freshSmall!, retailPrice: 20 });
    await writeListing(ctx, { storefront: thsSf!, sku: freshLarge!, retailPrice: 25 });
    await writeListing(ctx, { storefront: thsSf!, sku: freshMask!, retailPrice: 30 });

    await syncListingsForSku(ctx, gloveSmallId);
    await syncListingsForSku(ctx, gloveLargeId);
    await syncListingsForSku(ctx, maskId);

    // Give Beta manual retail prices but NO wholesale price for GLV-S (to test 422 no_wholesale_price).
    await writeListing(ctx, { storefront: betaSf!, sku: freshSmall!, retailPrice: 19 });
    await writeListing(ctx, { storefront: betaSf!, sku: freshMask!, retailPrice: 29 });
    await ctx.db.insert("wholesalePrices", {
      clientId: betaClientId,
      skuId: maskId,
      unitPrice: 18,
    });

    return {
      alphaClientId,
      alphaStorefrontId,
      betaClientId,
      betaStorefrontId,
      thsStorefrontId,
      glovesProductSlug: (await ctx.db.get(glovesProduct._id))!.slug,
      maskProductSlug: (await ctx.db.get(maskProduct._id))!.slug,
      gloveSmallId,
      gloveLargeId,
      maskId,
      alphaSfId: alphaSf!._id,
    };
  });

  return { t, ...seeded };
}

async function createApiKey(
  t: TestConvex<typeof schema>,
  storefrontId: Id<"storefronts">,
  label: string,
  scopes: Array<"catalog:read" | "orders:write" | "orders:read">,
) {
  return await t.mutation(internal.clientApi.createKey, {
    actor: ACTOR,
    storefrontId,
    label,
    scopes,
  });
}

test("authenticates Bearer keys, enforces scopes, revocation, and active storefront/client status", async () => {
  const { t, alphaStorefrontId, alphaClientId } = await setupFixture();
  const readOnly = await createApiKey(t, alphaStorefrontId, "Catalog only", [
    "catalog:read",
  ]);
  const fullKey = await createApiKey(t, alphaStorefrontId, "Full", [
    "catalog:read",
    "orders:write",
    "orders:read",
  ]);

  expect((await t.fetch("/api/v1/catalog", { method: "GET" })).status).toBe(401);
  expect(
    (
      await t.fetch("/api/v1/catalog", {
        method: "GET",
        headers: { authorization: "Bearer ths_live_unknown_key" },
      })
    ).status,
  ).toBe(401);

  // Scope check
  const missingWriteScope = await t.fetch("/api/v1/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${readOnly.rawKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({}),
  });
  expect(missingWriteScope.status).toBe(403);
  expect(
    (
      await t.fetch("/api/v1/orders?externalOrderId=X", {
        method: "GET",
        headers: { authorization: `Bearer ${readOnly.rawKey}` },
      })
    ).status,
  ).toBe(403);

  // Valid call stamps lastUsedAt and throttles writes for 5 minutes
  const ok1 = await t.fetch("/api/v1/catalog", {
    method: "GET",
    headers: { authorization: `Bearer ${fullKey.rawKey}` },
  });
  expect(ok1.status).toBe(200);
  const firstStamp = await t.run(
    async (ctx) => (await ctx.db.get(fullKey.keyId))?.lastUsedAt,
  );
  expect(firstStamp).toBe(Date.now());

  vi.advanceTimersByTime(60_000);
  await t.fetch("/api/v1/catalog", {
    method: "GET",
    headers: { authorization: `Bearer ${fullKey.rawKey}` },
  });
  const secondStamp = await t.run(
    async (ctx) => (await ctx.db.get(fullKey.keyId))?.lastUsedAt,
  );
  expect(secondStamp).toBe(firstStamp);

  vi.advanceTimersByTime(5 * 60_000);
  await t.fetch("/api/v1/catalog", {
    method: "GET",
    headers: { authorization: `Bearer ${fullKey.rawKey}` },
  });
  const thirdStamp = await t.run(
    async (ctx) => (await ctx.db.get(fullKey.keyId))?.lastUsedAt,
  );
  expect(thirdStamp).toBeGreaterThan(firstStamp!);

  // Paused storefront -> 403
  await t.run((ctx) => ctx.db.patch(alphaStorefrontId, { status: "paused" }));
  expect(
    (
      await t.fetch("/api/v1/catalog", {
        method: "GET",
        headers: { authorization: `Bearer ${fullKey.rawKey}` },
      })
    ).status,
  ).toBe(403);
  await t.run((ctx) => ctx.db.patch(alphaStorefrontId, { status: "active" }));

  // Paused client -> 403
  await t.run((ctx) => ctx.db.patch(alphaClientId, { status: "paused" }));
  expect(
    (
      await t.fetch("/api/v1/catalog", {
        method: "GET",
        headers: { authorization: `Bearer ${fullKey.rawKey}` },
      })
    ).status,
  ).toBe(403);
  await t.run((ctx) => ctx.db.patch(alphaClientId, { status: "active" }));

  // Revoke key (idempotent) -> 401
  const revoked1 = await t.mutation(internal.clientApi.revokeKey, {
    actor: ACTOR,
    keyId: fullKey.keyId,
  });
  expect(revoked1.alreadyRevoked).toBe(false);
  const revoked2 = await t.mutation(internal.clientApi.revokeKey, {
    actor: ACTOR,
    keyId: fullKey.keyId,
  });
  expect(revoked2.alreadyRevoked).toBe(true);
  expect(revoked2.revokedAt).toBe(revoked1.revokedAt);

  expect(
    (
      await t.fetch("/api/v1/catalog", {
        method: "GET",
        headers: { authorization: `Bearer ${fullKey.rawKey}` },
      })
    ).status,
  ).toBe(401);
});

test("catalog endpoints scope to offered active items, compute wholesalePrice, and never leak cost or qboItemId", async () => {
  const { t, alphaStorefrontId, glovesProductSlug, maskProductSlug } =
    await setupFixture();
  const alphaKey = await createApiKey(t, alphaStorefrontId, "Alpha", [
    "catalog:read",
  ]);
  const headers = { authorization: `Bearer ${alphaKey.rawKey}` };

  // Grouped catalog
  const catalogRes = await t.fetch("/api/v1/catalog?brand=medline&category=gloves", {
    method: "GET",
    headers,
  });
  expect(catalogRes.status).toBe(200);
  const catalogRaw = await catalogRes.text();
  expect(catalogRaw).not.toContain("QBO-SECRET");
  expect(catalogRaw).not.toContain('"cost"');
  expect(catalogRaw).not.toContain("MSK-PRO");

  const catalog = JSON.parse(catalogRaw);
  expect(catalog.storefront).toBe("alpha-med");
  expect(catalog.isDone).toBe(true);
  expect(catalog.products).toHaveLength(1);
  expect(catalog.products[0]).toMatchObject({
    slug: glovesProductSlug,
    brand: "Medline",
    variantCount: 2,
    inStock: true,
  });

  const variantsBySku = Object.fromEntries(
    catalog.products[0].variants.map((variant: { sku: string }) => [
      variant.sku,
      variant,
    ]),
  );
  // GLV-S uses explicit wholesalePrices.unitPrice (11.5); retailPrice is 20 * 0.8 = 16
  expect(variantsBySku["GLV-S"]).toMatchObject({
    sku: "GLV-S",
    label: "Small",
    gtin: "00123456789012",
    retailPrice: 16,
    wholesalePrice: 11.5,
    inStock: true,
    available: 10,
  });
  // GLV-L has no explicit wholesalePrice, so computes from Alpha's retail_discount 20% rule on THS retail 25 => 20
  expect(variantsBySku["GLV-L"]).toMatchObject({
    sku: "GLV-L",
    label: "Large",
    gtin: "00123456789013",
    retailPrice: 20,
    wholesalePrice: 20,
    inStock: true,
    available: 5,
  });

  // Flat SKUs endpoint with cursor pagination (limit=1)
  const skusPage1Res = await t.fetch("/api/v1/catalog/skus?limit=1", {
    method: "GET",
    headers,
  });
  expect(skusPage1Res.status).toBe(200);
  const skusPage1 = await skusPage1Res.json();
  expect(skusPage1.skus).toHaveLength(1);
  expect(skusPage1.isDone).toBe(false);
  expect(skusPage1.continueCursor).toBeTruthy();

  const skusPage2Res = await t.fetch(
    `/api/v1/catalog/skus?limit=1&cursor=${encodeURIComponent(skusPage1.continueCursor)}`,
    { method: "GET", headers },
  );
  expect(skusPage2Res.status).toBe(200);
  const skusPage2 = await skusPage2Res.json();
  expect(skusPage2.skus).toHaveLength(1);
  expect(skusPage2.isDone).toBe(true);
  expect(
    [skusPage1.skus[0].sku, skusPage2.skus[0].sku].sort(),
  ).toEqual(["GLV-L", "GLV-S"]);

  // Single product lookup by sku and slug; unoffered mask returns 404
  const bySku = await t.fetch("/api/v1/catalog/product?sku=GLV-S", {
    method: "GET",
    headers,
  });
  expect(bySku.status).toBe(200);
  expect((await bySku.json()).variants).toHaveLength(2);

  const bySlug = await t.fetch(
    `/api/v1/catalog/product?slug=${encodeURIComponent(glovesProductSlug)}`,
    { method: "GET", headers },
  );
  expect(bySlug.status).toBe(200);

  const missingParam = await t.fetch("/api/v1/catalog/product", {
    method: "GET",
    headers,
  });
  expect(missingParam.status).toBe(400);

  const unofferedBySku = await t.fetch("/api/v1/catalog/product?sku=MSK-PRO", {
    method: "GET",
    headers,
  });
  expect(unofferedBySku.status).toBe(404);

  const unofferedBySlug = await t.fetch(
    `/api/v1/catalog/product?slug=${encodeURIComponent(maskProductSlug)}`,
    { method: "GET", headers },
  );
  expect(unofferedBySlug.status).toBe(404);

  // Fallback when nextProductListIndex === 0 reads from storefrontListings
  await t.run((ctx) =>
    ctx.db.patch(alphaStorefrontId, { nextProductListIndex: 0 }),
  );
  const fallbackRes = await t.fetch("/api/v1/catalog?limit=10", {
    method: "GET",
    headers,
  });
  expect(fallbackRes.status).toBe(200);
  const fallback = await fallbackRes.json();
  expect(fallback.products).toHaveLength(2);
  expect(fallback.products.every((p: { variantCount: number }) => p.variantCount === 1)).toBe(true);
});

test("POST and GET /api/v1/orders enforce idempotency, refusals, channel=api, and tenant isolation", async () => {
  const { t, alphaStorefrontId, betaStorefrontId } = await setupFixture();
  const alphaKey = await createApiKey(t, alphaStorefrontId, "Alpha Orders", [
    "orders:write",
    "orders:read",
  ]);
  const betaKey = await createApiKey(t, betaStorefrontId, "Beta Orders", [
    "orders:write",
    "orders:read",
  ]);

  const alphaHeaders = {
    authorization: `Bearer ${alphaKey.rawKey}`,
    "content-type": "application/json",
  };
  const betaHeaders = {
    authorization: `Bearer ${betaKey.rawKey}`,
    "content-type": "application/json",
  };

  const validOrder = {
    externalOrderId: "ALPHA-1001",
    shipTo: {
      name: "Ada Buyer",
      address1: "1 Main St",
      address2: "Suite 4",
      city: "Irvine",
      state: "CA",
      postcode: "92618",
      country: "US",
    },
    items: [
      { sku: "GLV-S", quantity: 2, sellUnitPrice: 18 },
      { sku: "GLV-L", quantity: 1, sellUnitPrice: 24 },
    ],
  };

  // Invalid payload -> 400
  const badRes = await t.fetch("/api/v1/orders", {
    method: "POST",
    headers: alphaHeaders,
    body: JSON.stringify({ externalOrderId: "", shipTo: {}, items: [] }),
  });
  expect(badRes.status).toBe(400);

  // Unoffered SKU -> 422 not_listed
  const unofferedRes = await t.fetch("/api/v1/orders", {
    method: "POST",
    headers: alphaHeaders,
    body: JSON.stringify({
      ...validOrder,
      externalOrderId: "ALPHA-UNOFFERED",
      items: [{ sku: "MSK-PRO", quantity: 1 }],
    }),
  });
  expect(unofferedRes.status).toBe(422);
  expect(await unofferedRes.json()).toMatchObject({
    error: { code: "not_listed" },
  });

  // Missing wholesale price on manual storefront -> 422 no_wholesale_price
  const noWholesaleRes = await t.fetch("/api/v1/orders", {
    method: "POST",
    headers: betaHeaders,
    body: JSON.stringify({
      ...validOrder,
      externalOrderId: "BETA-NOPRICE",
      items: [{ sku: "GLV-S", quantity: 1 }],
    }),
  });
  expect(noWholesaleRes.status).toBe(422);
  expect(await noWholesaleRes.json()).toMatchObject({
    error: { code: "no_wholesale_price" },
  });

  // Create order -> 201 with channel="api"
  const createRes = await t.fetch("/api/v1/orders", {
    method: "POST",
    headers: alphaHeaders,
    body: JSON.stringify(validOrder),
  });
  expect(createRes.status).toBe(201);
  const created = await createRes.json();
  expect(created).toMatchObject({
    kind: "created",
    externalOrderId: "ALPHA-1001",
    status: "reserved",
    wholesaleTotal: 43, // 2 * 11.5 + 1 * 20
    sellTotal: 60, // 2 * 18 + 1 * 24
  });

  const storedOrder = await t.run((ctx) =>
    ctx.db.get(created.orderId as Id<"fulfillmentOrders">),
  );
  expect(storedOrder?.channel).toBe("api");

  // Idempotent replay -> 200 with same orderId and no extra reservation
  const replayRes = await t.fetch("/api/v1/orders", {
    method: "POST",
    headers: alphaHeaders,
    body: JSON.stringify(validOrder),
  });
  expect(replayRes.status).toBe(200);
  const replayed = await replayRes.json();
  expect(replayed).toMatchObject({
    kind: "existing",
    orderId: created.orderId,
    externalOrderId: "ALPHA-1001",
  });

  // Add one active shipment and one voided shipment
  await t.run(async (ctx) => {
    await ctx.db.insert("shipments", {
      orderId: created.orderId as Id<"fulfillmentOrders">,
      carrierCode: "ups",
      trackingNumber: "1Z999AA10123456784",
      shipDate: "2026-11-24",
      state: "label_created",
    });
    await ctx.db.insert("shipments", {
      orderId: created.orderId as Id<"fulfillmentOrders">,
      carrierCode: "ups",
      trackingNumber: "1ZVOIDED",
      voided: true,
      state: "voided",
    });
  });

  // Own storefront reads order & non-voided shipments
  const getOwn = await t.fetch("/api/v1/orders?externalOrderId=ALPHA-1001", {
    method: "GET",
    headers: alphaHeaders,
  });
  expect(getOwn.status).toBe(200);
  const ownOrder = await getOwn.json();
  expect(ownOrder).toMatchObject({
    orderId: created.orderId,
    externalOrderId: "ALPHA-1001",
    status: "reserved",
    paymentStatus: "unpaid",
    wholesaleTotal: 43,
    sellTotal: 60,
  });
  expect(ownOrder.lines).toHaveLength(2);
  expect(ownOrder.shipments).toEqual([
    {
      carrierCode: "ups",
      trackingNumber: "1Z999AA10123456784",
      shipDate: "2026-11-24",
    },
  ]);

  // Tenant isolation: Beta cannot read Alpha's order -> 404
  const getCrossTenant = await t.fetch(
    "/api/v1/orders?externalOrderId=ALPHA-1001",
    {
      method: "GET",
      headers: betaHeaders,
    },
  );
  expect(getCrossTenant.status).toBe(404);
});

test("markDispatched enqueues and delivers signed order.shipped webhook once and retries failures", async () => {
  const { t, alphaStorefrontId, betaStorefrontId } = await setupFixture();
  const alphaKey = await createApiKey(t, alphaStorefrontId, "Alpha", [
    "orders:write",
    "orders:read",
  ]);
  const betaKey = await createApiKey(t, betaStorefrontId, "Beta", [
    "orders:write",
  ]);

  // First webhook setup generates secret once
  const firstSetup = await t.mutation(internal.clientApi.updateWebhook, {
    actor: ACTOR,
    storefrontId: alphaStorefrontId,
    webhookUrl: "https://hooks.alpha-med.example/ths",
    webhookEnabled: true,
  });
  expect(firstSetup.webhookSecret).toMatch(/^whsec_[0-9a-f]{64}$/);

  // Updating without rotateSecret keeps secret hidden (returns null)
  const secondUpdate = await t.mutation(internal.clientApi.updateWebhook, {
    actor: ACTOR,
    storefrontId: alphaStorefrontId,
    webhookUrl: "https://hooks.alpha-med.example/ths-v2",
    webhookEnabled: true,
  });
  expect(secondUpdate.webhookSecret).toBeNull();

  // Rotating returns a fresh secret
  const rotated = await t.mutation(internal.clientApi.updateWebhook, {
    actor: ACTOR,
    storefrontId: alphaStorefrontId,
    webhookUrl: "https://hooks.alpha-med.example/ths-v2",
    webhookEnabled: true,
    rotateSecret: true,
  });
  expect(rotated.webhookSecret).toMatch(/^whsec_[0-9a-f]{64}$/);
  expect(rotated.webhookSecret).not.toBe(firstSetup.webhookSecret);
  const activeSecret = rotated.webhookSecret!;

  // Submit and pay an Alpha order + record a shipment
  const orderRes = await t.fetch("/api/v1/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${alphaKey.rawKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      externalOrderId: "ALPHA-SHIP-1",
      shipTo: {
        name: "Ada Buyer",
        address1: "1 Main St",
        city: "Irvine",
        state: "CA",
        postcode: "92618",
      },
      items: [{ sku: "GLV-S", quantity: 1 }],
    }),
  });
  const { orderId } = (await orderRes.json()) as {
    orderId: Id<"fulfillmentOrders">;
  };
  await t.mutation(internal.fulfillment.confirmPayment, {
    actor: ACTOR,
    orderId,
    note: "Paid via wire",
  });
  await t.run((ctx) =>
    ctx.db.insert("shipments", {
      orderId,
      carrierCode: "fedex",
      trackingNumber: "789123456789",
      shipDate: "2026-11-24",
      state: "label_created",
    }),
  );

  // Dispatch enqueues one delivery; replay of markDispatched does NOT duplicate
  await t.mutation(internal.fulfillment.markDispatched, {
    actor: ACTOR,
    orderId,
  });
  const replayDispatch = await t.mutation(internal.fulfillment.markDispatched, {
    actor: ACTOR,
    orderId,
  });
  expect(replayDispatch.kind).toBe("already_dispatched");

  const deliveries = await t.run((ctx) =>
    ctx.db
      .query("clientWebhookDeliveries")
      .withIndex("by_order_event", (q) =>
        q.eq("orderId", orderId).eq("event", "order.shipped"),
      )
      .collect(),
  );
  expect(deliveries).toHaveLength(1);
  const deliveryId = deliveries[0]!._id;

  // Deliver with mocked fetch and verify HMAC signature
  const received: Array<{
    url: string;
    headers: Headers;
    body: string;
  }> = [];
  const fetchSpy = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      received.push({
        url: input instanceof Request ? input.url : String(input),
        headers: new Headers(init?.headers),
        body: String(init?.body ?? ""),
      });
      return new Response("ok", { status: 200 });
    });

  await t.action(internal.clientApi.deliverWebhook, { deliveryId });

  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(received[0]!.url).toBe("https://hooks.alpha-med.example/ths-v2");
  const timestamp = Number(received[0]!.headers.get("x-ths-timestamp"));
  const signature = received[0]!.headers.get("x-ths-signature") ?? "";
  expect(
    await verifyWebhookSignature(activeSecret, timestamp, received[0]!.body, signature),
  ).toBe(true);
  expect(JSON.parse(received[0]!.body)).toMatchObject({
    event: "order.shipped",
    storefrontSlug: "alpha-med",
    externalOrderId: "ALPHA-SHIP-1",
    orderId,
    shipments: [
      {
        carrierCode: "fedex",
        trackingNumber: "789123456789",
        shipDate: "2026-11-24",
      },
    ],
  });

  const deliveredRow = await t.run((ctx) => ctx.db.get(deliveryId));
  expect(deliveredRow).toMatchObject({
    state: "delivered",
    attempts: 1,
    lastStatus: 200,
  });

  // Verify webhook retry -> failure after 3 failed attempts
  const orderRes2 = await t.fetch("/api/v1/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${alphaKey.rawKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      externalOrderId: "ALPHA-SHIP-FAIL",
      shipTo: {
        name: "Ada Buyer",
        address1: "1 Main St",
        city: "Irvine",
        state: "CA",
        postcode: "92618",
      },
      items: [{ sku: "GLV-S", quantity: 1 }],
    }),
  });
  const { orderId: failOrderId } = (await orderRes2.json()) as {
    orderId: Id<"fulfillmentOrders">;
  };
  await t.mutation(internal.fulfillment.confirmPayment, {
    actor: ACTOR,
    orderId: failOrderId,
    note: "Paid",
  });
  await t.mutation(internal.fulfillment.markDispatched, {
    actor: ACTOR,
    orderId: failOrderId,
  });
  const failDelivery = await t.run((ctx) =>
    ctx.db
      .query("clientWebhookDeliveries")
      .withIndex("by_order_event", (q) =>
        q.eq("orderId", failOrderId).eq("event", "order.shipped"),
      )
      .unique(),
  );
  fetchSpy.mockImplementation(async () => new Response("err", { status: 502 }));
  await t.action(internal.clientApi.deliverWebhook, {
    deliveryId: failDelivery!._id,
  });
  expect(await t.run((ctx) => ctx.db.get(failDelivery!._id))).toMatchObject({
    state: "pending",
    attempts: 1,
    lastStatus: 502,
  });
  await t.action(internal.clientApi.deliverWebhook, {
    deliveryId: failDelivery!._id,
  });
  expect(await t.run((ctx) => ctx.db.get(failDelivery!._id))).toMatchObject({
    state: "pending",
    attempts: 2,
    lastStatus: 502,
  });
  await t.action(internal.clientApi.deliverWebhook, {
    deliveryId: failDelivery!._id,
  });
  expect(await t.run((ctx) => ctx.db.get(failDelivery!._id))).toMatchObject({
    state: "failed",
    attempts: 3,
    lastStatus: 502,
  });

  // Storefront with webhooks disabled writes nothing on dispatch
  const betaOrderRes = await t.fetch("/api/v1/orders", {
    method: "POST",
    headers: {
      authorization: `Bearer ${betaKey.rawKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      externalOrderId: "BETA-NO-HOOK",
      shipTo: {
        name: "Bob Buyer",
        address1: "2 Main St",
        city: "Irvine",
        state: "CA",
        postcode: "92618",
      },
      items: [{ sku: "MSK-PRO", quantity: 1 }],
    }),
  });
  const { orderId: betaOrderId } = (await betaOrderRes.json()) as {
    orderId: Id<"fulfillmentOrders">;
  };
  await t.mutation(internal.fulfillment.confirmPayment, {
    actor: ACTOR,
    orderId: betaOrderId,
    note: "Paid",
  });
  await t.mutation(internal.fulfillment.markDispatched, {
    actor: ACTOR,
    orderId: betaOrderId,
  });
  const betaDeliveries = await t.run((ctx) =>
    ctx.db
      .query("clientWebhookDeliveries")
      .withIndex("by_storefront_created", (q) =>
        q.eq("storefrontId", betaStorefrontId),
      )
      .collect(),
  );
  expect(betaDeliveries).toEqual([]);
});

test("staff reads never expose keyHash or webhookSecret", async () => {
  const { t, alphaStorefrontId } = await setupFixture();
  const createdKey = await createApiKey(t, alphaStorefrontId, "Ops Key", [
    "catalog:read",
  ]);
  const updatedHook = await t.mutation(internal.clientApi.updateWebhook, {
    actor: ACTOR,
    storefrontId: alphaStorefrontId,
    webhookUrl: "https://hooks.alpha-med.example/events",
    webhookEnabled: true,
  });
  const storedKey = await t.run((ctx) => ctx.db.get(createdKey.keyId));

  const staff = t.withIdentity(STAFF);
  const [info, listed, bySlug] = await Promise.all([
    staff.query(api.clientApi.connectionInfo, {
      storefrontId: alphaStorefrontId,
    }),
    staff.query(api.storefronts.list, {}),
    staff.query(api.storefronts.getBySlug, { slug: "alpha-med" }),
  ]);

  expect(info?.webhook).toEqual({
    url: "https://hooks.alpha-med.example/events",
    enabled: true,
    hasSecret: true,
  });
  expect(info?.keys).toHaveLength(1);
  expect(info?.keys[0]).toMatchObject({
    label: "Ops Key",
    prefix: createdKey.prefix,
  });

  const serialized = JSON.stringify({ info, listed, bySlug });
  expect(serialized).not.toContain(storedKey!.keyHash);
  expect(serialized).not.toContain(createdKey.rawKey);
  expect(serialized).not.toContain(updatedHook.webhookSecret!);
  expect(serialized).not.toContain('"keyHash"');
  expect(serialized).not.toContain('"webhookSecret"');
});
