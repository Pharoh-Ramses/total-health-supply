import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };
const OTHER_ORG = {
  subject: "user_other",
  org_id: "org_other",
  org_slug: "convex-probe-other",
};
const NO_ORG = { subject: "user_no_org" };
type Tester = TestConvex<typeof schema>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-24T12:00:00Z"));
  vi.stubEnv("WMS_COMMAND_BEARER", "wms-secret-value");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function seeded(): Promise<Tester> {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  return t;
}

async function refusalCode(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    const data = (error as { data?: unknown }).data;
    const parsed = typeof data === "string" ? JSON.parse(data) : data;
    return typeof (parsed as { code?: unknown })?.code === "string"
      ? (parsed as { code: string }).code
      : null;
  }
}

async function skuByCode(t: Tester, code: string) {
  return await t.run(async (ctx) => {
    const row = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", code))
      .unique();
    if (!row) throw new Error(`Missing SKU ${code}`);
    return row;
  });
}

async function postWmsCommand(
  t: Tester,
  body: unknown,
  bearer?: string,
): Promise<Response> {
  return await t.fetch("/wms/command", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

test("storefront.create supports curated, filtered, and all modes with scoped convergence and validation", async () => {
  const t = await seeded();
  const staff = t.withIdentity(STAFF);

  // Give seeded SKUs costs so pricing rules can be verified cleanly
  const gloves = await skuByCode(t, "GLV-NIT-300");
  const gauze = await skuByCode(t, "GAU-4X4-100");
  const lido = await skuByCode(t, "LIDO-2-50");
  await t.mutation(internal.skus.setCost, { actor, skuId: gloves._id, cost: 8 });
  await t.mutation(internal.skus.setCost, { actor, skuId: gauze._id, cost: 3 });
  await t.mutation(internal.skus.setCost, { actor, skuId: lido._id, cost: 16 });

  // Invalid slug and duplicate slug are refused
  expect(
    await refusalCode(
      t.mutation(internal.storefronts.createConnection, {
        actor,
        slug: "bad slug!",
        name: "Bad",
        listsOtc: true,
        listsProviderOnly: false,
        hideSupplierIdentity: true,
      }),
    ),
  ).toBe("invalid_slug");

  expect(
    await refusalCode(
      t.mutation(internal.storefronts.createConnection, {
        actor,
        slug: "ths",
        name: "Duplicate",
        listsOtc: true,
        listsProviderOnly: false,
        hideSupplierIdentity: true,
      }),
    ),
  ).toBe("slug_taken");

  // 1. Curated mode: offers nothing by default
  const curated = await t.mutation(internal.storefronts.createConnection, {
    actor,
    slug: "curated-clinic",
    name: "Curated Clinic",
    contactEmail: "ops@curated.example",
    listsOtc: true,
    listsProviderOnly: true,
    packingSlipName: "Curated Clinic Supply",
    hideSupplierIdentity: true,
    paymentNote: "Net 30",
    catalogRule: { kind: "curated" },
    pricingRule: { kind: "match_ths_retail" },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(
    await t.query(api.storefronts.stats, { storefrontSlug: "curated-clinic" }),
  ).toEqual({ listingCount: 0, inStockCount: 0, brandCount: 0 });
  expect(
    await t.query(api.storefronts.facets, {
      storefrontSlug: "curated-clinic",
      now: Date.now(),
    }),
  ).toEqual({ brands: [], categories: [] });

  // 2. Filtered mode: brand=hospira OR category=wound-care
  const filtered = await t.mutation(internal.storefronts.createConnection, {
    actor,
    slug: "wound-partners",
    name: "Wound Partners",
    listsOtc: true,
    listsProviderOnly: true,
    hideSupplierIdentity: true,
    catalogRule: {
      kind: "filtered",
      brandSlugs: [" THS "],
      categorySlugs: ["Wound-Care"],
    },
    pricingRule: { kind: "match_ths_retail" },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const woundStats = await t.query(api.storefronts.stats, {
    storefrontSlug: "wound-partners",
  });
  expect(woundStats).toEqual({ listingCount: 2, inStockCount: 2, brandCount: 1 });
  const woundPage = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "wound-partners",
    now: Date.now(),
  });
  expect(woundPage.products.map((p) => p.sku).sort()).toEqual([
    "GAU-4X4-100",
    "GLV-NIT-300",
  ]);

  // 3. All mode (OTC only): lists gloves + gauze, excludes provider-only lidocaine
  const allOtc = await t.mutation(internal.storefronts.createConnection, {
    actor,
    slug: "otc-partner",
    name: "OTC Partner",
    listsOtc: true,
    listsProviderOnly: false,
    hideSupplierIdentity: false,
    catalogRule: { kind: "all" },
    pricingRule: { kind: "match_ths_retail" },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const otcPage = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "otc-partner",
    now: Date.now(),
  });
  expect(otcPage.products.map((p) => p.sku).sort()).toEqual([
    "GAU-4X4-100",
    "GLV-NIT-300",
  ]);

  // updateSettings enabling provider-only triggers convergence and lists lidocaine
  await t.mutation(internal.storefronts.updateSettings, {
    actor,
    storefrontId: allOtc.storefrontId,
    listsProviderOnly: true,
    packingSlipName: "OTC + Provider Partner",
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const expandedPage = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "otc-partner",
    now: Date.now(),
  });
  expect(expandedPage.products.map((p) => p.sku).sort()).toEqual([
    "GAU-4X4-100",
    "GLV-NIT-300",
    "LIDO-2-50",
  ]);

  // Directory and detail expose storefront config and clients queries include storefront._id
  const directory = await staff.query(api.storefronts.directory, {});
  expect(directory.map((row) => row.slug)).toContain("curated-clinic");
  expect(directory.find((row) => row.slug === "wound-partners")).toMatchObject({
    activeProductCount: 2,
    activeListingCount: 2,
    convergenceState: "idle",
    catalogRule: {
      kind: "filtered",
      brandSlugs: ["ths"],
      categorySlugs: ["wound-care"],
    },
  });

  const detail = await staff.query(api.storefronts.detail, {
    storefrontId: curated.storefrontId,
  });
  expect(detail).toMatchObject({
    storefront: { slug: "curated-clinic", convergenceState: "idle" },
    client: {
      packingSlipName: "Curated Clinic Supply",
      catalogRule: { kind: "curated" },
      pricingRule: { kind: "match_ths_retail" },
    },
    counts: { activeProductCount: 0, activeListingCount: 0 },
  });
  expect(detail?.brandOptions.map((b) => b.slug)).toEqual(["hospira", "ths"]);
  expect(detail?.categoryOptions.map((c) => c.slug)).toEqual([
    "pharmacy",
    "wound-care",
  ]);

  const clientsDir = await staff.query(api.clients.directory, {});
  const woundClientRow = clientsDir.find((c) => c._id === filtered.clientId);
  expect(woundClientRow?.storefront).toEqual({
    _id: filtered.storefrontId,
    name: "Wound Partners",
    slug: "wound-partners",
  });

  const clientDetail = await staff.query(api.clients.detail, {
    clientId: filtered.clientId,
  });
  expect(clientDetail?.storefront).toEqual({
    _id: filtered.storefrontId,
    name: "Wound Partners",
    slug: "wound-partners",
  });
});

test("product and SKU overrides converge immediately and never bypass hard guardrails", async () => {
  const t = await seeded();
  const staff = t.withIdentity(STAFF);

  // Create a multi-variant OTC product (2 active variants + 1 draft variant)
  const bx = await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "SYR-1ML-BX",
    title: "Precision Syringe 1mL (BX)",
    distributionClass: "otc",
    retailPrice: 14,
    changes: { brand: "BD", description: "Box of 100" },
  });
  const cs = await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "SYR-1ML-CS",
    title: "Precision Syringe 1mL (CS)",
    distributionClass: "otc",
    retailPrice: 120,
    changes: { brand: "BD", description: "Case of 1000" },
  });
  const bxDoc = await skuByCode(t, "SYR-1ML-BX");
  const productId = bxDoc.productId!;
  const draftVariant = await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "SYR-1ML-DR",
    title: "Precision Syringe 1mL (DR)",
    distributionClass: "otc",
    retailPrice: 50,
    productId,
    changes: { brand: "BD", status: "draft" },
  });

  const lido = await skuByCode(t, "LIDO-2-50");

  // Curated OTC-only storefront
  const conn = await t.mutation(internal.storefronts.createConnection, {
    actor,
    slug: "override-shop",
    name: "Override Shop",
    listsOtc: true,
    listsProviderOnly: false,
    hideSupplierIdentity: true,
    catalogRule: { kind: "curated" },
    pricingRule: { kind: "match_ths_retail" },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  // Include the multi-variant product -> immediate convergence without running timers
  const includeRes = await t.mutation(internal.storefronts.setCatalogOverride, {
    actor,
    storefrontId: conn.storefrontId,
    targetKind: "product",
    productId,
    decision: "include",
  });
  expect(includeRes).toEqual({ kind: "saved", decision: "include", syncedSkus: 3 });

  // Active variants are listed immediately; draft variant stays blocked
  const variantsAfterInclude = await staff.query(
    api.storefronts.productVariantsForSelection,
    { storefrontId: conn.storefrontId, productId },
  );
  expect(variantsAfterInclude.find((v) => v.skuId === bx.skuId)).toMatchObject({
    sku: "SYR-1ML-BX",
    listed: true,
    offered: true,
    offerReason: "product_include",
    retailPrice: 14,
  });
  expect(variantsAfterInclude.find((v) => v.sku === "SYR-1ML-CS")).toMatchObject({
    listed: true,
    offered: true,
    offerReason: "product_include",
    retailPrice: 120,
  });
  expect(variantsAfterInclude.find((v) => v.sku === "SYR-1ML-DR")).toMatchObject({
    listed: false,
    offered: false,
    offerReason: "inactive_sku",
  });

  // SKU-level exclude overrides product-level include immediately
  await t.mutation(internal.storefronts.setCatalogOverride, {
    actor,
    storefrontId: conn.storefrontId,
    targetKind: "sku",
    skuId: cs.skuId,
    decision: "exclude",
  });
  const variantsAfterExclude = await staff.query(
    api.storefronts.productVariantsForSelection,
    { storefrontId: conn.storefrontId, productId },
  );
  expect(variantsAfterExclude.find((v) => v.sku === "SYR-1ML-CS")).toMatchObject({
    listed: false,
    offered: false,
    offerReason: "sku_exclude",
    skuOverride: "exclude",
  });

  // catalogSelectionPage reflects partial offering and overrides
  const selectionOverridden = await staff.query(
    api.storefronts.catalogSelectionPage,
    {
      storefrontId: conn.storefrontId,
      offer: "overridden",
      paginationOpts: { numItems: 20, cursor: null },
    },
  );
  expect(selectionOverridden.page).toHaveLength(1);
  expect(selectionOverridden.page[0]).toMatchObject({
    _id: productId,
    variantCount: 3,
    offeredVariantCount: 1,
    listedVariantCount: 1,
    minPrice: 14,
    maxPrice: 14,
    productOverride: "include",
    hasSkuOverrides: true,
    effectiveStatus: "partial",
  });

  // Hard guardrails: SKU include on draft variant and provider-only SKU cannot list them
  await t.mutation(internal.storefronts.setCatalogOverride, {
    actor,
    storefrontId: conn.storefrontId,
    targetKind: "sku",
    skuId: draftVariant.skuId,
    decision: "include",
  });
  await t.mutation(internal.storefronts.setCatalogOverride, {
    actor,
    storefrontId: conn.storefrontId,
    targetKind: "product",
    productId: lido.productId!,
    decision: "include",
  });
  await t.mutation(internal.storefronts.setCatalogOverride, {
    actor,
    storefrontId: conn.storefrontId,
    targetKind: "sku",
    skuId: lido._id,
    decision: "include",
  });

  const lidoVariants = await staff.query(
    api.storefronts.productVariantsForSelection,
    { storefrontId: conn.storefrontId, productId: lido.productId! },
  );
  expect(lidoVariants[0]).toMatchObject({
    sku: "LIDO-2-50",
    listed: false,
    offered: false,
    offerReason: "distribution_class",
    skuOverride: "include",
  });
  expect(
    await t.query(api.storefronts.getListingBySlug, {
      storefrontSlug: "override-shop",
      slug: lido.slug,
      now: Date.now(),
    }),
  ).toBeNull();

  // Paused client/storefront cannot list included products either
  await t.mutation(internal.storefronts.updateSettings, {
    actor,
    storefrontId: conn.storefrontId,
    status: "paused",
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const pausedVariants = await staff.query(
    api.storefronts.productVariantsForSelection,
    { storefrontId: conn.storefrontId, productId },
  );
  expect(pausedVariants.every((v) => !v.listed && !v.offered)).toBe(true);
  expect(pausedVariants[0]?.offerReason).toBe("paused");

  // Resume and clear overrides -> curated rule removes the product immediately
  await t.mutation(internal.storefronts.updateSettings, {
    actor,
    storefrontId: conn.storefrontId,
    status: "active",
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  await t.mutation(internal.storefronts.setCatalogOverride, {
    actor,
    storefrontId: conn.storefrontId,
    targetKind: "sku",
    skuId: cs.skuId,
    decision: null,
  });
  await t.mutation(internal.storefronts.setCatalogOverride, {
    actor,
    storefrontId: conn.storefrontId,
    targetKind: "product",
    productId,
    decision: null,
  });
  expect(
    await t.query(api.storefronts.getListingBySlug, {
      storefrontSlug: "override-shop",
      slug: "precision-syringe-1ml",
      now: Date.now(),
    }),
  ).toBeNull();
});

test("pricing rules compute formula prices, preserve manual overrides, and fall back when cleared", async () => {
  const t = await seeded();
  const staff = t.withIdentity(STAFF);

  const gloves = await skuByCode(t, "GLV-NIT-300"); // THS retail = 12.85
  const gauze = await skuByCode(t, "GAU-4X4-100"); // THS retail = 6.50
  const lido = await skuByCode(t, "LIDO-2-50"); // THS retail = 29.00

  await t.mutation(internal.skus.setCost, { actor, skuId: gloves._id, cost: 10 });
  await t.mutation(internal.skus.setCost, { actor, skuId: gauze._id, cost: 4 });
  // Leave lido cost unset to test missing_cost behavior

  const conn = await t.mutation(internal.storefronts.createConnection, {
    actor,
    slug: "priced-clinic",
    name: "Priced Clinic",
    listsOtc: true,
    listsProviderOnly: true,
    hideSupplierIdentity: true,
    catalogRule: { kind: "all" },
    pricingRule: {
      kind: "cost_markup",
      markupPercent: 10, // gloves: 11 -> floor 25% = 13.34 -> .99 = 13.99; gauze: 4.40 -> floor 25% = 5.34 -> .99 = 5.99
      roundToCents: 99,
      minMarginPercent: 25,
    },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  // Check initial cost_markup + floor + .99 rounding
  const initialPage = await staff.query(api.storefronts.pricingPage, {
    storefrontId: conn.storefrontId,
    paginationOpts: { numItems: 20, cursor: null },
  });
  const bySku = (code: string) =>
    initialPage.page.find((row) => row.sku === code);
  expect(bySku("GLV-NIT-300")).toMatchObject({
    cost: 10,
    thsRetailPrice: 12.85,
    retailPrice: 13.99,
    manualRetailPrice: null,
    priceSource: "rule",
    listed: true,
  });
  expect(bySku("GAU-4X4-100")).toMatchObject({
    cost: 4,
    thsRetailPrice: 6.5,
    retailPrice: 5.99,
    manualRetailPrice: null,
    priceSource: "rule",
    listed: true,
  });
  // Lido has no cost -> price 0, unlisted, still visible in pricingPage as offered
  expect(bySku("LIDO-2-50")).toMatchObject({
    cost: null,
    retailPrice: 0,
    priceSource: "rule",
    listed: false,
  });

  // Set a manual override on gloves (plus wholesale override)
  const overrideSaved = await t.mutation(
    internal.storefronts.setSkuPriceOverride,
    {
      actor,
      storefrontId: conn.storefrontId,
      skuId: gloves._id,
      retailPrice: 18.5,
      wholesalePrice: 11.25,
    },
  );
  expect(overrideSaved).toEqual({
    kind: "saved",
    retailPrice: 18.5,
    manualRetailPrice: 18.5,
    wholesalePrice: 11.25,
    priceSource: "override",
    listed: true,
  });

  // onlyOverrides filter returns only gloves
  const overridesOnly = await staff.query(api.storefronts.pricingPage, {
    storefrontId: conn.storefrontId,
    onlyOverrides: true,
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(overridesOnly.page.map((r) => r.sku)).toEqual(["GLV-NIT-300"]);

  // Switch pricing rule to retail_discount 50% with 20% margin floor:
  // gauze: 50% off 6.50 = 3.25, floor at cost 4 / 0.8 = 5.00 -> 5.00
  // lido: 50% off 29 = 14.50 (no cost -> no floor clamp) -> 14.50
  // gloves: manual override 18.50 MUST BE PRESERVED!
  await t.mutation(internal.storefronts.setPricingRule, {
    actor,
    storefrontId: conn.storefrontId,
    pricingRule: {
      kind: "retail_discount",
      discountPercent: 50,
      minMarginPercent: 20,
    },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const afterDiscount = await staff.query(api.storefronts.pricingPage, {
    storefrontId: conn.storefrontId,
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(
    afterDiscount.page.find((r) => r.sku === "GLV-NIT-300"),
  ).toMatchObject({
    retailPrice: 18.5,
    manualRetailPrice: 18.5,
    priceSource: "override",
    listed: true,
  });
  expect(
    afterDiscount.page.find((r) => r.sku === "GAU-4X4-100"),
  ).toMatchObject({
    retailPrice: 5,
    manualRetailPrice: null,
    priceSource: "rule",
    marginPercent: 20,
    listed: true,
  });
  expect(afterDiscount.page.find((r) => r.sku === "LIDO-2-50")).toMatchObject({
    retailPrice: 14.5,
    manualRetailPrice: null,
    priceSource: "rule",
    listed: true,
  });

  // Clear gloves retail override -> immediately recomputes from retail_discount + floor (50% off 12.85 = 6.43, floor 10/0.8 = 12.50)
  const cleared = await t.mutation(internal.storefronts.setSkuPriceOverride, {
    actor,
    storefrontId: conn.storefrontId,
    skuId: gloves._id,
    retailPrice: null,
  });
  expect(cleared).toMatchObject({
    kind: "saved",
    retailPrice: 12.5,
    manualRetailPrice: null,
    wholesalePrice: 11.25,
    priceSource: "rule",
    listed: true,
  });

  // Switch to match_ths_retail -> all SKUs match THS retail
  await t.mutation(internal.storefronts.setPricingRule, {
    actor,
    storefrontId: conn.storefrontId,
    pricingRule: { kind: "match_ths_retail" },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  // Updating THS retail price updates match_ths_retail storefront automatically
  await t.mutation(internal.skus.setListing, {
    actor,
    skuId: gauze._id,
    retailPrice: 7.75,
  });
  const afterThsUpdate = await staff.query(api.storefronts.pricingPage, {
    storefrontId: conn.storefrontId,
    search: "gauze",
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(afterThsUpdate.page[0]).toMatchObject({
    sku: "GAU-4X4-100",
    thsRetailPrice: 7.75,
    retailPrice: 7.75,
    priceSource: "rule",
  });
});

test("per-storefront facets isolate brands/categories and sparse listIndex pagination has no gaps or duplicates", async () => {
  const t = await seeded();

  // Add 6 more active OTC products across 2 brands so we can create sparse listIndex gaps
  for (let i = 1; i <= 6; i += 1) {
    const skuCode = `SPARSE-${i}`;
    const brand = i % 2 === 0 ? "AlphaMed" : "BetaCare";
    const category = i % 2 === 0 ? "wound-care" : "pharmacy";
    const created = await t.mutation(internal.skus.createProduct, {
      actor,
      sku: skuCode,
      title: `Sparse Product ${i}`,
      distributionClass: "otc",
      retailPrice: 10 + i,
      changes: { brand },
    });
    await t.mutation(internal.skus.setListing, {
      actor,
      skuId: created.skuId,
      categorySlugs: [category],
    });
  }

  // Create a storefront with all products first (populates listIndex 0..8)
  const conn = await t.mutation(internal.storefronts.createConnection, {
    actor,
    slug: "isolated-store",
    name: "Isolated Store",
    listsOtc: true,
    listsProviderOnly: true,
    hideSupplierIdentity: true,
    catalogRule: { kind: "all" },
    pricingRule: { kind: "match_ths_retail" },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  // Now filter to AlphaMed + THS -> BetaCare and Hospira become inactive, leaving sparse listIndex gaps!
  await t.mutation(internal.storefronts.setCatalogRule, {
    actor,
    storefrontId: conn.storefrontId,
    catalogRule: {
      kind: "filtered",
      brandSlugs: ["alphamed"],
      categorySlugs: [],
    },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  // Per-storefront facets on isolated-store ONLY show AlphaMed and wound-care (3 products)
  const isolatedFacets = await t.query(api.storefronts.facets, {
    storefrontSlug: "isolated-store",
    now: Date.now(),
  });
  expect(isolatedFacets.brands).toEqual([
    { slug: "alphamed", title: "AlphaMed", productCount: 3 },
  ]);
  expect(isolatedFacets.categories).toEqual([
    { slug: "wound-care", title: "Wound Care", productCount: 3 },
  ]);

  const isolatedStats = await t.query(api.storefronts.stats, {
    storefrontSlug: "isolated-store",
  });
  expect(isolatedStats).toEqual({
    listingCount: 3,
    inStockCount: 0,
    brandCount: 1,
  });

  // THS facets still show all 4 brands (AlphaMed, BetaCare, Hospira, THS)
  const thsFacets = await t.query(api.storefronts.facets, {
    storefrontSlug: "ths",
    now: Date.now(),
  });
  expect(thsFacets.brands.map((b) => b.slug)).toEqual([
    "alphamed",
    "betacare",
    "hospira",
    "ths",
  ]);
  const thsStats = await t.query(api.storefronts.stats, {
    storefrontSlug: "ths",
  });
  expect(thsStats.brandCount).toBe(4);

  // Verify storefront really has sparse listIndex (nextProductListIndex > activeProductCount)
  const sfDoc = await t.run((ctx) => ctx.db.get(conn.storefrontId));
  expect((sfDoc?.nextProductListIndex ?? 0) > (sfDoc?.activeProductCount ?? 0)).toBe(
    true,
  );

  // Paginate ascending with pageSize = 2 -> page 1 gets 2 items, page 2 gets 1 item, zero duplicates/gaps
  const ascPage1 = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "isolated-store",
    page: 1,
    pageSize: 2,
    sort: "title-asc",
    now: Date.now(),
  });
  const ascPage2 = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "isolated-store",
    page: 2,
    pageSize: 2,
    sort: "title-asc",
    now: Date.now(),
  });
  expect(ascPage1.total).toBe(3);
  expect(ascPage1.products).toHaveLength(2);
  expect(ascPage1.isDone).toBe(false);
  expect(ascPage2.products).toHaveLength(1);
  expect(ascPage2.isDone).toBe(true);
  const ascSkus = [...ascPage1.products, ...ascPage2.products].map((p) => p.sku);
  expect(new Set(ascSkus).size).toBe(3);
  expect(ascSkus.sort()).toEqual(["SPARSE-2", "SPARSE-4", "SPARSE-6"]);

  // Paginate descending with pageSize = 2 -> exact reverse, zero duplicates/gaps
  const descPage1 = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "isolated-store",
    page: 1,
    pageSize: 2,
    sort: "title-desc",
    now: Date.now(),
  });
  const descPage2 = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "isolated-store",
    page: 2,
    pageSize: 2,
    sort: "title-desc",
    now: Date.now(),
  });
  expect(descPage1.products).toHaveLength(2);
  expect(descPage2.products).toHaveLength(1);
  const descSkus = [...descPage1.products, ...descPage2.products].map((p) => p.sku);
  expect(new Set(descSkus).size).toBe(3);
  expect(descSkus.sort()).toEqual(["SPARSE-2", "SPARSE-4", "SPARSE-6"]);

  // Category filter on isolated storefront returns only its 3 wound-care products, not THS's
  const catPage = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "isolated-store",
    categorySlug: "wound-care",
    page: 1,
    pageSize: 2,
    now: Date.now(),
  });
  expect(catPage.total).toBe(3);
  expect(catPage.products).toHaveLength(2);
  expect(catPage.isDone).toBe(false);
});

test("generation-guarded convergeListings drops superseded runs cleanly", async () => {
  const t = await seeded();

  const conn = await t.mutation(internal.storefronts.createConnection, {
    actor,
    slug: "gen-clinic",
    name: "Gen Clinic",
    listsOtc: true,
    listsProviderOnly: true,
    hideSupplierIdentity: true,
    catalogRule: { kind: "all" },
    pricingRule: { kind: "match_ths_retail" },
  });
  // Before timers run, generation is 1 and state is running
  const gen1State = await t.run((ctx) => ctx.db.get(conn.storefrontId));
  expect(gen1State?.convergenceGeneration).toBe(1);
  expect(gen1State?.convergenceState).toBe("running");

  // Supersede with generation 2 (curated) before generation 1 runs
  const ruleRes = await t.mutation(internal.storefronts.setCatalogRule, {
    actor,
    storefrontId: conn.storefrontId,
    catalogRule: { kind: "curated" },
  });
  expect(ruleRes.generation).toBe(2);

  // Directly executing a stale generation-1 call exits immediately without touching state or listings
  const staleResult = await t.mutation(internal.migrations.convergeListings, {
    storefrontId: conn.storefrontId,
    generation: 1,
  });
  expect(staleResult).toEqual({ isDone: true, skus: 0, skipped: true });
  const stillRunning = await t.run((ctx) => ctx.db.get(conn.storefrontId));
  expect(stillRunning?.convergenceGeneration).toBe(2);
  expect(stillRunning?.convergenceState).toBe("running");

  // Running scheduled tasks completes generation 2 and sets state back to idle
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  const doneState = await t.run((ctx) => ctx.db.get(conn.storefrontId));
  expect(doneState?.convergenceGeneration).toBe(2);
  expect(doneState?.convergenceState).toBe("idle");
  expect(doneState?.activeProductCount).toBe(0);
});

test("fulfillment.createManual uses formula-derived wholesale price when no manual wholesalePrices row exists", async () => {
  const t = await seeded();
  const gloves = await skuByCode(t, "GLV-NIT-300");
  const lido = await skuByCode(t, "LIDO-2-50");
  await t.mutation(internal.skus.setCost, { actor, skuId: gloves._id, cost: 10 });

  // Formula-priced storefront with NO manual wholesalePrices rows
  const formulaConn = await t.mutation(internal.storefronts.createConnection, {
    actor,
    slug: "formula-partner",
    name: "Formula Partner",
    listsOtc: true,
    listsProviderOnly: true,
    hideSupplierIdentity: true,
    catalogRule: { kind: "all" },
    pricingRule: { kind: "cost_markup", markupPercent: 30 }, // gloves -> $13.00
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const shipTo = {
    shipToName: "Dr. Rivera",
    shipToAddress1: "500 Clinic Way",
    shipToCity: "Irvine",
    shipToState: "CA",
    shipToPostcode: "92618",
  };

  // Accepted without a wholesalePrices row, using formula price 13.00
  const order = await t.mutation(internal.fulfillment.createManual, {
    actor,
    storefrontSlug: "formula-partner",
    externalOrderId: "FP-1001",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });
  expect(order.kind).toBe("created");
  const createdOrder = await t.run((ctx) => ctx.db.get(order.orderId));
  expect(createdOrder?.wholesaleTotal).toBe(26);

  // Explicit wholesalePrices row takes precedence over formula when present
  await t.mutation(internal.storefronts.setSkuPriceOverride, {
    actor,
    storefrontId: formulaConn.storefrontId,
    skuId: gloves._id,
    wholesalePrice: 11.5,
  });
  const overrideOrder = await t.mutation(internal.fulfillment.createManual, {
    actor,
    storefrontSlug: "formula-partner",
    externalOrderId: "FP-1002",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });
  const overrideDoc = await t.run((ctx) => ctx.db.get(overrideOrder.orderId));
  expect(overrideDoc?.wholesaleTotal).toBe(23);

  // Manual-pricing storefront without a wholesalePrices row still refuses with no_wholesale_price
  const manualConn = await t.mutation(internal.storefronts.createConnection, {
    actor,
    slug: "manual-partner",
    name: "Manual Partner",
    listsOtc: true,
    listsProviderOnly: true,
    hideSupplierIdentity: true,
    catalogRule: { kind: "all" },
    pricingRule: { kind: "manual" },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  await t.mutation(internal.storefronts.setSkuPriceOverride, {
    actor,
    storefrontId: manualConn.storefrontId,
    skuId: lido._id,
    retailPrice: 30,
  });

  expect(
    await refusalCode(
      t.mutation(internal.fulfillment.createManual, {
        actor,
        storefrontSlug: "manual-partner",
        externalOrderId: "MP-1001",
        ...shipTo,
        items: [{ sku: "LIDO-2-50", quantity: 1 }],
      }),
    ),
  ).toBe("no_wholesale_price");
});

test("storefront admin queries and WMS commands enforce staff authentication and command boundaries", async () => {
  const t = await seeded();
  const thsSf = await t.run(async (ctx) =>
    (await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique())!,
  );
  const product = await t.run(async (ctx) => (await ctx.db.query("products").first())!);
  const sku = await skuByCode(t, "GLV-NIT-300");

  // All 5 staff queries fail closed for anonymous, NO_ORG, and OTHER_ORG
  const queries = [
    ["directory", (client: Tester) => client.query(api.storefronts.directory, {})],
    [
      "detail",
      (client: Tester) =>
        client.query(api.storefronts.detail, { storefrontId: thsSf._id }),
    ],
    [
      "catalogSelectionPage",
      (client: Tester) =>
        client.query(api.storefronts.catalogSelectionPage, {
          storefrontId: thsSf._id,
          paginationOpts: { numItems: 10, cursor: null },
        }),
    ],
    [
      "productVariantsForSelection",
      (client: Tester) =>
        client.query(api.storefronts.productVariantsForSelection, {
          storefrontId: thsSf._id,
          productId: product._id,
        }),
    ],
    [
      "pricingPage",
      (client: Tester) =>
        client.query(api.storefronts.pricingPage, {
          storefrontId: thsSf._id,
          paginationOpts: { numItems: 10, cursor: null },
        }),
    ],
  ] as const;

  for (const [name, run] of queries) {
    await expect(run(t), name).rejects.toThrow(/unauthenticated/);
    await expect(run(t.withIdentity(NO_ORG)), name).rejects.toThrow(/forbidden/);
    await expect(run(t.withIdentity(OTHER_ORG)), name).rejects.toThrow(
      /forbidden/,
    );
    await expect(run(t.withIdentity(STAFF)), name).resolves.toBeDefined();
  }

  // All 6 WMS commands work through /wms/command with bearer and reject unauthorized callers
  const createBody = {
    command: "storefront.create",
    actor,
    args: {
      slug: "route-clinic",
      name: "Route Clinic",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: true,
      catalogRule: { kind: "curated" },
      pricingRule: { kind: "match_ths_retail" },
    },
  };
  expect((await postWmsCommand(t, createBody)).status).toBe(401);
  expect((await postWmsCommand(t, createBody, "wrong-secret")).status).toBe(401);

  const createdRes = await postWmsCommand(t, createBody, "wms-secret-value");
  expect(createdRes.status).toBe(200);
  const createdJson = (await createdRes.json()) as {
    ok: boolean;
    result: { storefrontId: Id<"storefronts">; slug: string };
  };
  expect(createdJson.ok).toBe(true);
  const storefrontId = createdJson.result.storefrontId;

  const settingsRes = await postWmsCommand(
    t,
    {
      command: "storefront.updateSettings",
      actor,
      args: { storefrontId, paymentNote: "Updated via route" },
    },
    "wms-secret-value",
  );
  expect(settingsRes.status).toBe(200);

  const catalogRuleRes = await postWmsCommand(
    t,
    {
      command: "storefront.setCatalogRule",
      actor,
      args: { storefrontId, catalogRule: { kind: "all" } },
    },
    "wms-secret-value",
  );
  expect(catalogRuleRes.status).toBe(200);

  const overrideRes = await postWmsCommand(
    t,
    {
      command: "storefront.setCatalogOverride",
      actor,
      args: {
        storefrontId,
        targetKind: "sku",
        skuId: sku._id,
        decision: "include",
      },
    },
    "wms-secret-value",
  );
  expect(overrideRes.status).toBe(200);

  const badPricingRes = await postWmsCommand(
    t,
    {
      command: "storefront.setPricingRule",
      actor,
      args: {
        storefrontId,
        pricingRule: { kind: "cost_markup", markupPercent: -10 },
      },
    },
    "wms-secret-value",
  );
  expect(badPricingRes.status).toBe(422);
  expect(await badPricingRes.json()).toMatchObject({
    ok: false,
    error: { code: "invalid_markup" },
  });

  const pricingRuleRes = await postWmsCommand(
    t,
    {
      command: "storefront.setPricingRule",
      actor,
      args: {
        storefrontId,
        pricingRule: { kind: "retail_discount", discountPercent: 10 },
      },
    },
    "wms-secret-value",
  );
  expect(pricingRuleRes.status).toBe(200);

  const skuPriceRes = await postWmsCommand(
    t,
    {
      command: "storefront.setSkuPriceOverride",
      actor,
      args: { storefrontId, skuId: sku._id, retailPrice: 11.99 },
    },
    "wms-secret-value",
  );
  expect(skuPriceRes.status).toBe(200);
  expect(await skuPriceRes.json()).toMatchObject({
    ok: true,
    result: { kind: "saved", retailPrice: 11.99, priceSource: "override" },
  });

  await t.finishAllScheduledFunctions(vi.runAllTimers);
});
