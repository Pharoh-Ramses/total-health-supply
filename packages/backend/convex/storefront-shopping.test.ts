import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

test("search continues beyond 48 active matches without dropping or repeating products", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  await t.run(async (ctx) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    if (!storefront) throw new Error("Missing storefront");
    for (let i = 0; i < 55; i++) {
      const productId = await ctx.db.insert("products", {
        groupKey: `title:searchprobe syringe ${i}::unbranded`,
        slug: `search-${i}`,
        title: `Searchprobe syringe ${i}`,
        brandSlug: "unbranded",
        description:
          "<table><tr><td>Packaging</td><td>Box of 100</td></tr></table>",
        distributionClass: "otc",
        status: "active",
        variantCount: 1,
      });
      const skuId = await ctx.db.insert("skus", {
        sku: `SEARCH-${i}`,
        slug: `search-${i}`,
        title: `Searchprobe syringe ${i}`,
        productId,
        variantLabel: `SEARCH-${i}`,
        description:
          "<table><tr><td>Packaging</td><td>Box of 100</td></tr></table>",
        distributionClass: "otc",
        status: "active",
      });
      await ctx.db.insert("storefrontListings", {
        storefrontId: storefront._id,
        skuId,
        productId,
        variantLabel: `SEARCH-${i}`,
        sku: `SEARCH-${i}`,
        slug: `search-${i}`,
        title: `Searchprobe syringe ${i}`,
        searchText: `searchprobe syringe SEARCH-${i}`,
        distributionClass: "otc",
        active: true,
        brandSlug: "unbranded",
        retailPrice: 10,
        onHand: 0,
        reserved: 0,
        available: 0,
        inStock: false,
        categories: [],
        listIndex: i + 100,
      });
      await ctx.db.insert("storefrontProducts", {
        storefrontId: storefront._id,
        productId,
        slug: `search-${i}`,
        title: `Searchprobe syringe ${i}`,
        brandSlug: "unbranded",
        distributionClass: "otc",
        searchText: `searchprobe syringe ${i} search-${i}`,
        categories: [],
        active: true,
        inStock: false,
        variantCount: 1,
        minRetailPrice: 10,
        maxRetailPrice: 10,
        defaultSkuId: skuId,
        defaultSku: `SEARCH-${i}`,
        defaultPackaging: "Box of 100",
        listIndex: i + 100,
      });
    }
  });
  const first = await t.query(api.storefronts.searchPage, {
    storefrontSlug: "ths",
    query: "Searchprobe",
    cursor: null,
    now: Date.now(),
  });
  expect(first.products).toHaveLength(48);
  expect(first.isDone).toBe(false);
  expect(first.products[0].packaging).toBe("Box of 100");
  expect(first.products[0].description).toBeNull();
  const second = await t.query(api.storefronts.searchPage, {
    storefrontSlug: "ths",
    query: "Searchprobe",
    cursor: first.continueCursor,
    now: Date.now(),
  });
  expect(second.products).toHaveLength(7);
  expect(second.isDone).toBe(true);
  expect(
    new Set([...first.products, ...second.products].map((p) => p.sku)).size,
  ).toBe(55);
});

test("an empty historical product index cannot hide active listings or their departments", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  await t.run(async (ctx) => {
    const shop = (await ctx.db.query("storefronts").withIndex("by_slug", q => q.eq("slug", "ths")).unique())!;
    await ctx.db.patch(shop._id, { activeProductCount: 0, inStockProductCount: 0 });
    for (const row of await ctx.db.query("storefrontProducts").collect()) {
      if (row.storefrontId === shop._id) await ctx.db.patch(row._id, { active: false });
    }
    for (const facet of await ctx.db.query("storefrontFacets").collect()) {
      if (facet.storefrontId === shop._id) await ctx.db.patch(facet._id, { productCount: 0 });
    }
    for (const category of await ctx.db.query("categories").collect()) {
      await ctx.db.patch(category._id, { groupedProductCount: 0 });
    }
  });
  const shop = { storefrontSlug: "ths", now: Date.now() };
  const item = await t.query(api.storefronts.getListingBySlug, { ...shop, slug: "gauze-sponges-4x4" });
  expect(item?.sku).toBe("GAU-4X4-100");
  const all = await t.query(api.storefronts.catalogPage, shop);
  expect(all.products).toHaveLength(3);
  expect(all.total).toBe(3);
  const category = await t.query(api.storefronts.catalogPage, { ...shop, categorySlug: "wound-care" });
  expect(category.products.map(row => row.sku)).toContain(item!.sku);
  const facets = await t.query(api.storefronts.facets, shop);
  expect(facets.categories.find(row => row.slug === "wound-care")?.productCount).toBe(2);
  expect(await t.query(api.categories.getBySlug, { slug: "wound-care" })).toMatchObject({ productCount: 2 });
  expect(await t.query(api.categories.listRoots, {})).toContainEqual(
    expect.objectContaining({ slug: "wound-care", productCount: 2 }),
  );
  const stats = await t.query(api.storefronts.stats, { storefrontSlug: "ths" });
  expect(stats).toMatchObject({ listingCount: 3, brandCount: 2 });
  const suggestions = await t.query(api.storefronts.search, { ...shop, query: "gauze", limit: 8 });
  expect(suggestions.map(row => row.sku)).toContain(item!.sku);
  const results = await t.query(api.storefronts.searchPage, { ...shop, query: "gauze", cursor: null });
  expect(results.products.map(row => row.sku)).toContain(item!.sku);
  const sitemap = await t.query(api.storefronts.sitemapPage, { storefrontSlug: "ths", pageIndex: 0, pageSize: 10 });
  expect(sitemap.map(row => row.slug)).toContain(item!.slug);
});

test("WooCommerce import keeps product counts and selected options across pages and repeated runs", async ({ onTestFinished }) => {
  vi.useFakeTimers();
  onTestFinished(() => vi.useRealTimers());
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  await t.run(async (ctx) => {
    await ctx.db.insert("categories", {
      title: "Dressings", slug: "dressings", wooCommerceId: 901, isRoot: true, productCount: 0,
    });
    await ctx.db.insert("skus", {
      sku: "DUK 6412",
      slug: "dukal-sponges",
      title: "Dukal Sterile Gauze (Box of 50)",
      distributionClass: "otc",
      status: "active",
      wooCategoryIds: [901],
      wooRetailPrice: 4.05,
      importListIndex: 0,
    });
    for (let i = 1; i <= 26; i++) {
      await ctx.db.insert("skus", {
        sku: `SIZE-${i}`,
        slug: `dressing-${i}`,
        title: "Wound Dressing",
        distributionClass: "otc",
        status: "active",
        wooParentId: 602,
        variantLabel: `${i} inches`,
        wooRetailPrice: 10 + i,
        importListIndex: i,
      });
    }
  });
  const shop = { storefrontSlug: "ths", now: Date.now() };
  for (let i = 0; i < 2; i++) {
    await t.mutation(internal.importWoo.startStitch, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const search = await t.query(api.storefronts.searchPage, { ...shop, query: "DUK 6412", cursor: null });
    expect(search.products.map(p => p.sku)).toEqual(["DUK 6412"]);
    const category = await t.query(api.storefronts.catalogPage, { ...shop, categorySlug: "dressings" });
    expect(category.products.map(p => p.sku)).toEqual(["DUK 6412"]);
    expect(category.total).toBe(1);
    expect(await t.query(api.storefronts.stats, { storefrontSlug: "ths" })).toMatchObject({ listingCount: 5 });
    const option = await t.query(api.storefronts.getListingBySlug, { ...shop, slug: "dressing-26" });
    expect(option?.variants).toHaveLength(26);
    expect(option?.variants?.find(v => v.skuId === option.selectedSkuId)?.sku).toBe("SIZE-26");
    const items = await t.query(api.storefronts.getListingsByIds, { ...shop, skuIds: ["DUK 6412"] });
    expect(items[0]).toMatchObject({ sellingUnit: "Box of 50" });
    const progress = await t.withIdentity(STAFF).query(api.importWoo.progress, {});
    expect(progress.thsListingCount).toBe(30);
  }
});

test("a fresh WooCommerce import groups old listings, adds new ones and preserves a manual price", async () => {
  const t = convexTest(schema, modules);
  const shop = { storefrontSlug: "ths", now: Date.now() };
  const storefrontId = await t.run(async ctx => {
    const clientId = await ctx.db.insert("clients", {
      slug: "ths", name: "THS", status: "active", listsOtc: true, listsProviderOnly: false, hideSupplierIdentity: false,
    });
    const storefrontId = await ctx.db.insert("storefronts", {
      clientId, slug: "ths", name: "Shop", status: "active", nextProductListIndex: 7,
      activeProductCount: 0, activeListingCount: 0, nextListIndex: 0,
    });
    await ctx.db.insert("categories", {
      slug: "gloves", title: "Gloves", isRoot: true, productCount: 0, wooCommerceId: 25,
    });
    await ctx.db.insert("brands", { slug: "gloveco", title: "Gloveco", productCount: 0 });
    return storefrontId;
  });
  const base = {
    brand: "Gloveco", wooRetailPrice: 3.75, wooCategoryIds: [25],
    status: "active" as const, distributionClass: "otc" as const,
  };
  const stitch = () => t.mutation(internal.importWoo.stitchPage, { cursor: null, processed: 0, listed: 0 });
  await t.run(async ctx => {
    await ctx.db.insert("skus", { ...base, sku: "NEW", slug: "new", title: "New Gloves", importListIndex: 0 });
  });
  await stitch();
  const first = await t.query(api.storefronts.catalogPage, shop);
  expect(first.products.map(item => item.sku)).toEqual(["NEW"]);
  await t.run(async ctx => {
    const skuId = await ctx.db.insert("skus", {
      ...base, sku: "OLD", slug: "old", title: "Older Gloves", importListIndex: 1,
    });
    await ctx.db.insert("storefrontListings", {
      skuId, storefrontId, sku: "OLD", slug: "old", title: "Older Gloves", brandSlug: "gloveco",
      brand: "Gloveco", distributionClass: "otc", active: true, searchText: "older gloves",
      retailPrice: 9, manualRetailPrice: 9, onHand: 0, reserved: 0, available: 0, inStock: false,
      categories: [], listIndex: 1,
    });
    await ctx.db.patch(storefrontId, { activeListingCount: 2, nextListIndex: 2 });
    await ctx.db.insert("skus", { ...base, sku: "THIRD", slug: "third", title: "Third Gloves", importListIndex: 2 });
    await ctx.db.insert("skus", { ...base, sku: "HIDDEN", slug: "hidden", title: "Hidden Gloves", importListIndex: 3, status: "draft" });
  });
  await stitch();
  const results = await t.query(api.storefronts.catalogPage, { ...shop, categorySlug: "gloves" });
  expect(results.products.map(item => item.sku).sort()).toEqual(["NEW", "OLD", "THIRD"]);
  expect(results.products.find(item => item.sku === "OLD")?.retailPrice).toBe(9);
  expect((await t.query(api.storefronts.facets, shop)).brands).toEqual([
    { slug: "gloveco", title: "Gloveco", productCount: 3 },
  ]);
});
