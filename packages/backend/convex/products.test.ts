import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api, internal } from "./_generated/api";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };
type Tester = TestConvex<typeof schema>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-20T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

async function seeded(): Promise<Tester> {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  return t;
}

test("seed.demo populates products, productCategories, storefrontProducts, and grouped counts", async () => {
  const t = await seeded();
  const state = await t.run(async (ctx) => ({
    products: await ctx.db.query("products").collect(),
    productCategories: await ctx.db.query("productCategories").collect(),
    storefrontProducts: await ctx.db.query("storefrontProducts").collect(),
    storefronts: await ctx.db.query("storefronts").collect(),
    categories: await ctx.db.query("categories").collect(),
    brands: await ctx.db.query("brands").collect(),
  }));

  expect(state.products).toHaveLength(3);
  expect(state.productCategories).toHaveLength(3);
  expect(state.storefrontProducts).toHaveLength(6);

  const ths = state.storefronts.find((s) => s.slug === "ths");
  expect(ths).toMatchObject({
    activeProductCount: 3,
    inStockProductCount: 3,
    nextProductListIndex: 3,
  });

  const woundCare = state.categories.find((c) => c.slug === "wound-care");
  expect(woundCare?.groupedProductCount).toBe(2);
  const pharmacy = state.categories.find((c) => c.slug === "pharmacy");
  expect(pharmacy?.groupedProductCount).toBe(1);

  const thsBrand = state.brands.find((b) => b.slug === "ths");
  expect(thsBrand?.groupedProductCount).toBe(2);
  const hospira = state.brands.find((b) => b.slug === "hospira");
  expect(hospira?.groupedProductCount).toBe(1);
});

test("multi-variant SKUs share one parent product, roll up prices/stock/categories, and appear in WMS grouped view and productDetail", async () => {
  const t = await seeded();

  const bx = await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "SYR-BX",
    title: "Tuberculin Syringe 1mL (BX)",
    distributionClass: "otc",
    retailPrice: 12.5,
    gtin: "00382903284125",
    changes: {
      brand: "BD",
      description: "<p>SYR-BX</p><p>27G x 1/2 in, Box of 100</p>",
    },
  });
  const cs = await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "SYR-CS",
    title: "Tuberculin Syringe 1mL (CS)",
    distributionClass: "otc",
    retailPrice: 110,
    changes: {
      brand: "BD",
      description: "<p>SYR-CS</p><p>27G x 1/2 in, Case of 1000</p>",
    },
  });

  await t.mutation(internal.skus.setListing, {
    actor,
    skuId: bx.skuId,
    categorySlugs: ["wound-care"],
  });
  await t.mutation(internal.skus.setListing, {
    actor,
    skuId: cs.skuId,
    categorySlugs: ["pharmacy"],
  });
  await t.mutation(internal.inventory.setCount, {
    actor,
    skuId: cs.skuId,
    onHand: 15,
    reason: "Initial case stock",
  });

  const detail = await t.query(api.skus.productDetail, { skuId: bx.skuId });
  expect(detail?.product).toMatchObject({
    sku: "SYR-BX",
    variantLabel: "27G x 1/2 in, Box of 100 (BX)",
    gtin: "00382903284125",
  });
  expect(detail?.productGroup).toMatchObject({
    title: "Tuberculin Syringe 1mL",
    variantCount: 2,
  });
  expect(detail?.variants).toHaveLength(2);
  expect(detail?.variants.map((v) => v.sku)).toEqual(["SYR-BX", "SYR-CS"]);
  expect(detail?.variants.find((v) => v.sku === "SYR-CS")?.available).toBe(15);

  const grouped = await t.query(api.skus.groupedProductsPage, {
    view: "active",
    search: "Tuberculin",
    searchBy: "name",
    paginationOpts: { numItems: 25, cursor: null },
  });
  expect(grouped.page).toHaveLength(1);
  expect(grouped.page[0]).toMatchObject({
    title: "Tuberculin Syringe 1mL",
    brand: "BD",
    variantCount: 2,
    listedVariantCount: 2,
    minRetailPrice: 12.5,
    maxRetailPrice: 110,
    totalAvailable: 15,
    primarySkuId: cs.skuId,
    primarySku: "SYR-CS",
  });
  expect(grouped.page[0].variants.map((v) => v.sku)).toEqual([
    "SYR-BX",
    "SYR-CS",
  ]);

  const byCategory = await t.query(api.skus.groupedProductsPage, {
    view: "active",
    category: "pharmacy",
    paginationOpts: { numItems: 25, cursor: null },
  });
  expect(byCategory.page.map((row) => row.title)).toContain(
    "Tuberculin Syringe 1mL",
  );

  // Edit variantLabel and gtin, and ensure productId stays stable when title changes.
  const beforeGroupId = detail!.productGroup!._id;
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: bx.skuId,
    changes: {
      title: "Tuberculin Syringe 1mL Custom Name (BX)",
      variantLabel: "Box of 100",
      gtin: "00382903284999",
    },
  });
  const afterEdit = await t.query(api.skus.productDetail, { skuId: bx.skuId });
  expect(afterEdit?.productGroup?._id).toBe(beforeGroupId);
  expect(afterEdit?.product).toMatchObject({
    variantLabel: "Box of 100",
    gtin: "00382903284999",
  });

  // Archiving one variant keeps parent active with 1 remaining variant.
  await t.mutation(internal.skus.archive, { actor, skuId: cs.skuId });
  const afterOneArchived = await t.query(api.skus.productDetail, {
    skuId: bx.skuId,
  });
  expect(afterOneArchived?.productGroup?.variantCount).toBe(1);

  const thsState = await t.run(async (ctx) => {
    const ths = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    const rollup = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_product", (q) =>
        q.eq("storefrontId", ths!._id).eq("productId", beforeGroupId),
      )
      .unique();
    const bd = await ctx.db
      .query("brands")
      .withIndex("by_slug", (q) => q.eq("slug", "bd"))
      .unique();
    return { ths, rollup, bd };
  });
  expect(thsState.rollup).toMatchObject({
    active: true,
    inStock: false,
    variantCount: 1,
    minRetailPrice: 12.5,
    maxRetailPrice: 12.5,
    defaultSkuId: bx.skuId,
  });
  expect(thsState.bd?.groupedProductCount).toBe(1);

  // Archiving the last variant hides the storefrontProduct and decrements counts.
  await t.mutation(internal.skus.archive, { actor, skuId: bx.skuId });
  const afterAllArchived = await t.run(async (ctx) => {
    const ths = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    const product = await ctx.db.get(beforeGroupId);
    const bd = await ctx.db
      .query("brands")
      .withIndex("by_slug", (q) => q.eq("slug", "bd"))
      .unique();
    return { ths, product, bd };
  });
  expect(afterAllArchived.product?.status).toBe("archived");
  expect(afterAllArchived.ths?.activeProductCount).toBe(3);
  expect(afterAllArchived.bd?.groupedProductCount).toBe(0);

  // Restoring brings the product back as draft.
  await t.mutation(internal.skus.restore, { actor, skuId: bx.skuId });
  const afterRestore = await t.run((ctx) => ctx.db.get(beforeGroupId));
  expect(afterRestore?.status).toBe("draft");
});

test("migrations.groupProducts collapses multi-page multi-variant SKUs and a repeat run writes nothing", async () => {
  const t = await seeded();

  await t.run(async (ctx) => {
    const ths = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    const woundCare = await ctx.db
      .query("categories")
      .withIndex("by_slug", (q) => q.eq("slug", "wound-care"))
      .unique();
    if (!ths || !woundCare) throw new Error("Missing seeded storefront/category");

    // Create 35 ungrouped SKUs (> GROUP_PAGE = 25) spanning:
    // - 30 variants of one shared base title across (PR) and (BX)
    // - 2 Woo variable variants with wooParentId = 9001
    // - 3 distinct singletons
    for (let i = 0; i < 30; i += 1) {
      const uom = i % 2 === 0 ? "pr" : "bx";
      const sku = `STK-${String(i).padStart(3, "0")}`;
      const skuId = await ctx.db.insert("skus", {
        sku,
        title: `Jobst Compression Stocking(${uom})`,
        slug: `jobst-${i}`,
        brand: "BSN Medical",
        description: `<p>${sku}</p><p>Waist High, Size ${i}</p>`,
        distributionClass: "otc",
        status: "active",
      });
      await ctx.db.insert("skuCategories", {
        skuId,
        categoryId: woundCare._id,
        listIndex: 100 + i,
      });
      await ctx.db.insert("storefrontListings", {
        storefrontId: ths._id,
        skuId,
        sku,
        slug: `jobst-${i}`,
        title: `Jobst Compression Stocking(${uom})`,
        brand: "BSN Medical",
        brandSlug: "bsn-medical",
        distributionClass: "otc",
        searchText: `${sku} jobst compression stocking`,
        retailPrice: 20 + i,
        onHand: i === 5 ? 4 : 0,
        reserved: 0,
        available: i === 5 ? 4 : 0,
        inStock: i === 5,
        listIndex: 100 + i,
        categories: [{ slug: "wound-care", title: "Wound Care" }],
        active: true,
      });
    }

    for (const [idx, label, price] of [
      [1, "10mL Vial", 5.85],
      [2, "30mL Vial", 8.55],
    ] as const) {
      const sku = `BAC-${idx}`;
      const skuId = await ctx.db.insert("skus", {
        sku,
        title: `Bacteriostatic Water – ${label}`,
        slug: `bac-${idx}`,
        brand: "Hospira",
        wooParentId: 9001,
        distributionClass: "provider_only",
        status: "active",
      });
      await ctx.db.insert("storefrontListings", {
        storefrontId: ths._id,
        skuId,
        sku,
        slug: `bac-${idx}`,
        title: `Bacteriostatic Water – ${label}`,
        brand: "Hospira",
        brandSlug: "hospira",
        distributionClass: "provider_only",
        searchText: `${sku} bacteriostatic water ${label}`,
        retailPrice: price,
        onHand: 0,
        reserved: 0,
        available: 0,
        inStock: false,
        listIndex: 200 + idx,
        categories: [],
        active: true,
      });
    }

    for (let i = 0; i < 3; i += 1) {
      const sku = `SOLO-${i}`;
      await ctx.db.insert("skus", {
        sku,
        title: `Standalone Supply ${i}`,
        slug: `standalone-${i}`,
        distributionClass: "otc",
        status: "active",
      });
    }
  });

  await t.mutation(internal.migrations.groupProducts, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  const snapshot = () =>
    t.run(async (ctx) => ({
      products: await ctx.db.query("products").collect(),
      productCategories: await ctx.db.query("productCategories").collect(),
      storefrontProducts: await ctx.db.query("storefrontProducts").collect(),
      storefrontListings: await ctx.db.query("storefrontListings").collect(),
      skus: await ctx.db.query("skus").collect(),
      storefronts: await ctx.db.query("storefronts").collect(),
      categories: await ctx.db.query("categories").collect(),
      brands: await ctx.db.query("brands").collect(),
    }));

  const first = await snapshot();

  // 3 seeded + 1 Jobst group (30 SKUs) + 1 Woo group (2 SKUs) + 3 singletons = 8 products
  expect(first.products).toHaveLength(8);
  expect(first.skus.every((s) => s.productId !== undefined)).toBe(true);
  expect(first.skus.every((s) => Boolean(s.variantLabel))).toBe(true);

  const jobst = first.products.find(
    (p) => p.groupKey === "title:jobst compression stocking::bsn-medical",
  );
  expect(jobst).toMatchObject({
    title: "Jobst Compression Stocking",
    brand: "BSN Medical",
    variantCount: 30,
    status: "active",
  });

  const ths = first.storefronts.find((s) => s.slug === "ths")!;
  const jobstRollup = first.storefrontProducts.find(
    (sp) => sp.storefrontId === ths._id && sp.productId === jobst!._id,
  );
  expect(jobstRollup).toMatchObject({
    active: true,
    inStock: true,
    variantCount: 30,
    minRetailPrice: 20,
    maxRetailPrice: 49,
    defaultSku: "STK-005",
  });

  const wooGroup = first.products.find((p) => p.groupKey === "woo:9001");
  expect(wooGroup).toMatchObject({
    title: "Bacteriostatic Water",
    variantCount: 2,
    distributionClass: "provider_only",
  });
  const wooRollup = first.storefrontProducts.find(
    (sp) => sp.storefrontId === ths._id && sp.productId === wooGroup!._id,
  );
  expect(wooRollup).toMatchObject({
    minRetailPrice: 5.85,
    maxRetailPrice: 8.55,
    variantCount: 2,
  });

  // THS activeProductCount: 3 seeded + 1 jobst + 1 woo = 5; inStock: 3 seeded + 1 jobst = 4
  expect(ths.activeProductCount).toBe(5);
  expect(ths.inStockProductCount).toBe(4);

  // Repeat run must be strictly idempotent (zero changes across every table).
  await t.mutation(internal.migrations.groupProducts, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await snapshot()).toEqual(first);
});

test("skus.groupedProductsPage enforces staff access", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  await expect(
    t.query(api.skus.groupedProductsPage, {
      paginationOpts: { numItems: 10, cursor: null },
    }),
  ).rejects.toThrow(/unauthenticated/);
});
