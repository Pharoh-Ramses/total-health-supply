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
    expectedMovementId: null,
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

test("storefront public queries serve collapsed grouped products, exact-SKU search past 500 chars, parent and leaf slug resolution, and leaf getListingsByIds", async () => {
  const t = await seeded();
  const now = Date.now();

  const bx = await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "SYR-BX",
    title: "Tuberculin Syringe 1mL (BX)",
    distributionClass: "otc",
    retailPrice: 12.5,
    changes: {
      brand: "BD",
      description:
        "<table><tr><td>Packaging</td><td>Box of 100</td></tr></table>",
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
      description:
        "<table><tr><td>Packaging</td><td>Case of 1000</td></tr></table>",
    },
  });
  // Unpriced and draft sibling variants must stay excluded from public detail variants.
  await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "SYR-FREE",
    title: "Tuberculin Syringe 1mL (EA)",
    distributionClass: "otc",
    retailPrice: 0,
    changes: { brand: "BD" },
  });
  await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "SYR-DRAFT",
    title: "Tuberculin Syringe 1mL (PK)",
    distributionClass: "otc",
    retailPrice: 25,
    changes: { brand: "BD", status: "draft" },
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

  // 3 seeded products + 1 collapsed Tuberculin group = 4 grouped products.
  const stats = await t.query(api.storefronts.stats, { storefrontSlug: "ths" });
  expect(stats).toEqual({ listingCount: 4, inStockCount: 3, brandCount: 3 });

  const facets = await t.query(api.storefronts.facets, {
    storefrontSlug: "ths",
    now,
  });
  expect(facets.brands.find((b) => b.slug === "bd")?.productCount).toBe(1);
  expect(facets.categories.find((c) => c.slug === "wound-care")?.productCount).toBe(3);
  expect(facets.categories.find((c) => c.slug === "pharmacy")?.productCount).toBe(2);

  const rootCats = await t.query(api.categories.listRoots, {});
  expect(rootCats.find((c) => c.slug === "wound-care")?.productCount).toBe(3);
  const pharmacyCat = await t.query(api.categories.getBySlug, { slug: "pharmacy" });
  expect(pharmacyCat?.productCount).toBe(2);

  // Catalog browse returns 4 collapsed rows, with price range and variantCount on the grouped product.
  const page = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    now,
  });
  expect(page.total).toBe(4);
  expect(page.products).toHaveLength(4);
  const groupedCard = page.products.find((p) => p.title === "Tuberculin Syringe 1mL");
  expect(groupedCard).toMatchObject({
    slug: "tuberculin-syringe-1ml",
    variantCount: 2,
    minRetailPrice: 12.5,
    maxRetailPrice: 110,
    minAdvertisedPrice: 12.5,
    maxAdvertisedPrice: 110,
    retailPrice: 12.5,
    advertisedPrice: 12.5,
    packaging: "Box of 100",
  });

  // Price sorts use minRetailPrice (asc) and maxRetailPrice (desc).
  const priceDesc = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    sort: "price-desc",
    now,
  });
  expect(priceDesc.products[0]?.slug).toBe("tuberculin-syringe-1ml");

  const priceAsc = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    sort: "price-asc",
    now,
  });
  expect(priceAsc.products[0]?.sku).toBe("GAU-4X4-100");

  // Brand and category filters read grouped storefrontProducts.
  const bdPage = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    brandSlug: "bd",
    now,
  });
  expect(bdPage.total).toBe(1);
  expect(bdPage.products.map((p) => p.slug)).toEqual(["tuberculin-syringe-1ml"]);

  const pharmPage = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    categorySlug: "pharmacy",
    now,
  });
  expect(pharmPage.total).toBe(2);
  expect(pharmPage.products.map((p) => p.slug)).toContain("tuberculin-syringe-1ml");

  // Featured and sitemap return canonical grouped product slugs.
  const featured = await t.query(api.storefronts.featured, {
    storefrontSlug: "ths",
    limit: 10,
    now,
  });
  expect(featured.every((item) => item.productId !== undefined)).toBe(true);

  const sitemap = await t.query(api.storefronts.sitemapPage, {
    storefrontSlug: "ths",
    pageIndex: 0,
    pageSize: 50,
  });
  expect(sitemap).toHaveLength(4);
  expect(sitemap.map((entry) => entry.slug)).toContain("tuberculin-syringe-1ml");

  // getListingBySlug resolves the parent product slug with only active variants and no selectedSkuId.
  const byParentSlug = await t.query(api.storefronts.getListingBySlug, {
    storefrontSlug: "ths",
    slug: "tuberculin-syringe-1ml",
    now,
  });
  expect(byParentSlug).toMatchObject({
    slug: "tuberculin-syringe-1ml",
    variantCount: 2,
    minRetailPrice: 12.5,
    maxRetailPrice: 110,
  });
  expect(byParentSlug?.selectedSkuId).toBeUndefined();
  expect(byParentSlug?.variants?.map((v) => v.sku)).toEqual(["SYR-BX", "SYR-CS"]);
  expect(byParentSlug?.variants?.map((v) => v.packaging)).toEqual([
    "Box of 100",
    "Case of 1000",
  ]);

  // getListingBySlug resolves a leaf SKU slug to the parent product with selectedSkuId pre-selected.
  const csSkuDoc = await t.run((ctx) => ctx.db.get(cs.skuId));
  const byLeafSlug = await t.query(api.storefronts.getListingBySlug, {
    storefrontSlug: "ths",
    slug: csSkuDoc!.slug,
    now,
  });
  expect(byLeafSlug).toMatchObject({
    slug: "tuberculin-syringe-1ml",
    selectedSkuId: cs.skuId,
    variantCount: 2,
  });
  expect(byLeafSlug?.variants).toHaveLength(2);

  // getListingsByIds still resolves exact leaf SKUs for cart/checkout/company pricing.
  const byIds = await t.query(api.storefronts.getListingsByIds, {
    storefrontSlug: "ths",
    skuIds: [cs.skuId, "SYR-BX"],
    now,
  });
  expect(byIds.map((item) => ({ skuId: item.skuId, sku: item.sku, retailPrice: item.retailPrice }))).toEqual([
    { skuId: cs.skuId, sku: "SYR-CS", retailPrice: 110 },
    { skuId: bx.skuId, sku: "SYR-BX", retailPrice: 12.5 },
  ]);

  // Exact-SKU search succeeds even when searchText hit the 500-char cap and omitted the SKU.
  await t.run(async (ctx) => {
    const ths = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    const sp = await ctx.db
      .query("storefrontProducts")
      .withIndex("by_storefront_slug", (q) =>
        q.eq("storefrontId", ths!._id).eq("slug", "tuberculin-syringe-1ml"),
      )
      .unique();
    await ctx.db.patch(sp!._id, {
      searchText: "tuberculin syringe truncated without case code",
    });
  });

  const exactSearch = await t.query(api.storefronts.search, {
    storefrontSlug: "ths",
    query: "syr-cs",
    limit: 8,
    now,
  });
  expect(exactSearch.map((p) => p.slug)).toEqual(["tuberculin-syringe-1ml"]);

  const exactSearchPage = await t.query(api.storefronts.searchPage, {
    storefrontSlug: "ths",
    query: "SYR-CS",
    cursor: null,
    now,
  });
  expect(exactSearchPage.products.map((p) => p.slug)).toEqual([
    "tuberculin-syringe-1ml",
  ]);
});

test("storefront queries fall back to storefrontListings when nextProductListIndex is 0", async () => {
  const t = convexTest(schema, modules);
  const now = Date.now();
  await t.run(async (ctx) => {
    const clientId = await ctx.db.insert("clients", {
      slug: "legacy",
      name: "Legacy",
      status: "active",
      listsOtc: true,
      listsProviderOnly: true,
      hideSupplierIdentity: false,
    });
    const storefrontId = await ctx.db.insert("storefronts", {
      slug: "legacy",
      name: "Legacy Shop",
      clientId,
      status: "active",
      activeListingCount: 1,
      inStockListingCount: 1,
      nextListIndex: 1,
    });
    const skuId = await ctx.db.insert("skus", {
      sku: "LEG-1",
      title: "Legacy Bandage",
      slug: "legacy-bandage",
      distributionClass: "otc",
      status: "active",
    });
    await ctx.db.insert("storefrontListings", {
      storefrontId,
      skuId,
      sku: "LEG-1",
      slug: "legacy-bandage",
      title: "Legacy Bandage",
      brandSlug: "legacy",
      distributionClass: "otc",
      searchText: "leg-1 legacy bandage",
      retailPrice: 9,
      onHand: 10,
      reserved: 0,
      available: 10,
      inStock: true,
      listIndex: 0,
      categories: [],
      active: true,
    });
  });

  const page = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "legacy",
    now,
  });
  expect(page.total).toBe(1);
  expect(page.products.map((p) => p.sku)).toEqual(["LEG-1"]);

  const searched = await t.query(api.storefronts.search, {
    storefrontSlug: "legacy",
    query: "legacy",
    limit: 10,
    now,
  });
  expect(searched.map((p) => p.sku)).toEqual(["LEG-1"]);

  const stats = await t.query(api.storefronts.stats, {
    storefrontSlug: "legacy",
  });
  expect(stats.listingCount).toBe(1);
});

async function listedProduct(
  t: Tester,
  sku: string,
  title: string,
  distributionClass: "otc" | "provider_only",
  retailPrice: number,
) {
  const created = await t.mutation(internal.skus.createProduct, {
    actor,
    sku,
    title,
    distributionClass,
    retailPrice,
  });
  await t.mutation(internal.skus.setListing, {
    actor,
    skuId: created.skuId,
    categorySlugs: ["pharmacy"],
  });
  return created.skuId;
}

test("a restricted SKU leaves the THS shop's product page and search, and returns when staff reclassify it", async () => {
  const t = await seeded();
  const now = Date.now();
  const skuId = await listedProduct(
    t,
    "TRZ-1",
    "Tirzepatide Vial",
    "provider_only",
    50,
  );
  const onShop = () =>
    t.query(api.storefronts.getListingBySlug, {
      storefrontSlug: "ths",
      slug: "tirzepatide-vial",
      now,
    });
  const searched = async () =>
    (
      await t.query(api.storefronts.search, {
        storefrontSlug: "ths",
        query: "Tirzepatide",
        limit: 8,
        now,
      })
    ).map((row) => row.sku);

  expect(await onShop()).toMatchObject({ sku: "TRZ-1" });
  expect(await searched()).toEqual(["TRZ-1"]);

  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId,
    changes: { distributionClass: "restricted" },
  });
  expect(await onShop()).toBeNull();
  expect(await searched()).toEqual([]);
  expect(
    (await t.query(api.skus.productDetail, { skuId }))?.listingBlocks,
  ).toMatchObject([{ block: "distribution_class" }]);

  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId,
    changes: { distributionClass: "provider_only" },
  });
  expect(await onShop()).toMatchObject({ sku: "TRZ-1" });
  expect(await searched()).toEqual(["TRZ-1"]);
});

test("one active restricted variant restricts its product, and the shop sells only the other variant", async () => {
  const t = await seeded();
  await listedProduct(t, "SEM-BX", "Semaglutide Pen (BX)", "otc", 10);
  const caseSku = await listedProduct(
    t,
    "SEM-CS",
    "Semaglutide Pen (CS)",
    "otc",
    90,
  );

  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: caseSku,
    changes: { distributionClass: "restricted" },
  });

  const grouped = await t.query(api.skus.groupedProductsPage, {
    view: "active",
    search: "Semaglutide",
    searchBy: "name",
    paginationOpts: { numItems: 25, cursor: null },
  });
  expect(grouped.page).toMatchObject([
    { title: "Semaglutide Pen", distributionClass: "restricted" },
  ]);
  const page = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    now: Date.now(),
  });
  expect(
    page.products.find((row) => row.title === "Semaglutide Pen"),
  ).toMatchObject({ variantCount: 1, minRetailPrice: 10, maxRetailPrice: 10 });
});
