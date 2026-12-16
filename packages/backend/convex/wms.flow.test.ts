import { convexTest, type TestConvex } from "convex-test";
import type { FunctionArgs } from "convex/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };
type Tester = TestConvex<typeof schema>;

const address = {
  firstName: "Ada",
  lastName: "Buyer",
  address1: "1 Main St",
  city: "Irvine",
  state: "CA",
  postcode: "92618",
  country: "US",
  email: "ada@example.com",
};

const shipTo = {
  shipToName: "Ada Lovelace",
  shipToAddress1: "1 Market St",
  shipToCity: "San Francisco",
  shipToState: "CA",
  shipToPostcode: "94105",
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-09T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function seeded(): Promise<Tester> {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  await t.mutation(internal.migrations.finishBackfill, { dryRun: false });
  return t;
}

async function skuIdOf(t: Tester, sku: string): Promise<Id<"skus">> {
  const row = await t.run(async (ctx) =>
    ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", sku))
      .unique(),
  );
  if (!row) throw new Error(`no sku ${sku}`);
  return row._id;
}

async function level(t: Tester, sku: string) {
  const skuId = await skuIdOf(t, sku);
  const row = await t.query(api.inventory.stockForSku, { skuId });
  return { onHand: row?.onHand, reserved: row?.reserved };
}

async function countTarget(t: Tester, sku: string) {
  const skuId = await skuIdOf(t, sku);
  const stock = await t.query(api.inventory.stockForSku, { skuId });
  return { skuId, expectedMovementId: stock!.lastPhysicalMovementId };
}

async function setStock(t: Tester, sku: string, onHand: number) {
  await t.mutation(internal.inventory.setCount, {
    actor,
    ...(await countTarget(t, sku)),
    onHand,
    reason: "test setup",
  });
}

async function weigh(t: Tester, sku: string, weightOz: number) {
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: await skuIdOf(t, sku),
    changes: { weightOz },
  });
}

async function checkout(
  t: Tester,
  paymentId: string,
  lines: Array<{ sku: string; quantity: number }>,
  status = "COMPLETED",
) {
  return await t.mutation(internal.fulfillment.acceptCheckout, {
    clerkUserId: "buyer_1",
    email: "ada@example.com",
    squarePaymentId: paymentId,
    paymentStatus: status,
    total: 10,
    environment: "sandbox",
    billing: address,
    shipping: address,
    lineItems: lines.map((line) => ({
      sku: line.sku,
      title: line.sku,
      slug: line.sku.toLowerCase(),
      quantity: line.quantity,
      unitPrice: 5,
      lineTotal: 5 * line.quantity,
      purchaseType: "one_time" as const,
    })),
  });
}

async function manual(
  t: Tester,
  externalOrderId: string,
  items: Array<{ sku: string; quantity: number }>,
) {
  const created = await t.mutation(internal.fulfillment.createManual, {
    actor,
    storefrontSlug: "northside",
    externalOrderId,
    ...shipTo,
    items,
  });
  return created.orderId;
}

async function detail(t: Tester, orderId: Id<"fulfillmentOrders">) {
  const found = await t.query(api.fulfillment.orderDetail, { orderId });
  if (!found) throw new Error("order missing");
  return found;
}

async function totals(t: Tester) {
  const read = await t.query(api.overview.totals, {});
  if (read.totals.kind !== "counted") throw new Error("totals are not counted");
  return read.totals.counts;
}

async function jobs(t: Tester) {
  return await t.run(async (ctx) => ({
    shipstation: await ctx.db.query("shipstationJobs").collect(),
    qbo: await ctx.db.query("qboStockJobs").collect(),
  }));
}

function refusalOf(error: unknown): { code?: string } {
  const raw = (error as { data?: unknown }).data;
  const data: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
  return typeof data === "object" && data !== null
    ? (data as { code?: string })
    : {};
}

/** convex-test keeps no content type; a real upload URL records the request's Content-Type here. */
async function uploaded(t: Tester, bytes: string, contentType: string) {
  return await t.run(async (ctx) => {
    const id = await ctx.storage.store(new Blob([bytes]));
    await (
      ctx.db as unknown as {
        patch: (id: string, value: object) => Promise<void>;
      }
    ).patch(id, { contentType });
    return id;
  });
}

async function refused(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (
      refusalOf(error).code ??
      (error instanceof Error ? error.message : "error")
    );
  }
  throw new Error("expected a refusal");
}

async function onShop(t: Tester, slug: string, storefrontSlug = "ths") {
  return await t.query(api.storefronts.getListingBySlug, {
    storefrontSlug,
    slug,
    now: Date.now(),
  });
}

async function shopCount(t: Tester, storefrontSlug = "ths") {
  const stats = await t.query(api.storefronts.stats, { storefrontSlug });
  return { listed: stats.listingCount, inStock: stats.inStockCount };
}

async function brandCount(t: Tester, slug: string) {
  const facets = await t.query(api.storefronts.facets, {
    storefrontSlug: "ths",
    now: Date.now(),
  });
  return facets.brands.find((brand) => brand.slug === slug)?.productCount ?? 0;
}

test("a product is on the THS shop once it has a price, with no publish step; draft and archive hide it and keep history", async () => {
  const t = await seeded();
  const start = await shopCount(t);
  const created = await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "SYR-10",
    title: "Syringe 10 mL",
    distributionClass: "otc",
    changes: { brand: "Acme", description: "Luer lock", qboItemId: "77" },
  });
  const before = await t.query(api.skus.productDetail, {
    skuId: created.skuId,
  });
  expect(before?.listing).toEqual({ listed: false, retailPrice: 0 });
  expect(before?.listingBlocks).toEqual([
    { block: "missing_price", message: "Set a retail price above zero." },
  ]);
  expect(before?.product.slug).toBe("syringe-10-ml");
  expect(await onShop(t, "syringe-10-ml")).toBeNull();
  expect(await shopCount(t)).toEqual(start);

  await t.mutation(internal.skus.setListing, {
    actor,
    skuId: created.skuId,
    retailPrice: 9.5,
    categorySlugs: ["wound-care"],
  });
  expect(await onShop(t, "syringe-10-ml")).toMatchObject({
    sku: "SYR-10",
    retailPrice: 9.5,
  });
  const listed = await t.query(api.skus.productDetail, {
    skuId: created.skuId,
  });
  expect(listed?.listing).toEqual({ listed: true, retailPrice: 9.5 });
  expect(listed?.listingBlocks).toEqual([]);
  expect(await shopCount(t)).toEqual({ ...start, listed: start.listed + 1 });
  expect(await brandCount(t, "acme")).toBe(1);

  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: created.skuId,
    changes: { title: "Syringe, 10 mL, sterile" },
  });
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: created.skuId,
    changes: { description: "Sterile luer lock", brand: null },
  });
  const edited = await t.query(api.skus.productDetail, {
    skuId: created.skuId,
  });
  expect(edited?.product).toMatchObject({
    title: "Syringe, 10 mL, sterile",
    slug: "syringe-10-ml",
    description: "Sterile luer lock",
    brand: null,
    qboItemId: "77",
    distributionClass: "otc",
  });
  expect(await brandCount(t, "acme")).toBe(0);

  await t.mutation(internal.inventory.setCount, {
    actor,
    skuId: created.skuId,
    expectedMovementId: null,
    onHand: 4,
    reason: "first count",
  });
  expect(await shopCount(t)).toEqual({
    listed: start.listed + 1,
    inStock: start.inStock + 1,
  });

  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: created.skuId,
    changes: { status: "draft" },
  });
  expect(await onShop(t, "syringe-10-ml")).toBeNull();
  expect(
    (await t.query(api.skus.productDetail, { skuId: created.skuId }))
      ?.listingBlocks,
  ).toMatchObject([{ block: "archived_or_draft" }]);
  expect(await shopCount(t)).toEqual(start);
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: created.skuId,
    changes: { status: "active" },
  });
  expect(await onShop(t, "syringe-10-ml")).toMatchObject({ retailPrice: 9.5 });

  await t.mutation(internal.skus.archive, { actor, skuId: created.skuId });
  expect(await onShop(t, "syringe-10-ml")).toBeNull();
  expect(await shopCount(t)).toEqual(start);
  const history = await t.query(api.inventory.movementsPage, {
    skuId: created.skuId,
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(history.page.map((row) => row.type)).toEqual(["adjust"]);
  const active = await t.query(api.skus.productsPage, {
    paginationOpts: { numItems: 50, cursor: null },
  });
  expect(active.page.some((row) => row.sku === "SYR-10")).toBe(false);
  const archived = await t.query(api.skus.productsPage, {
    view: "archived",
    paginationOpts: { numItems: 50, cursor: null },
  });
  expect(archived.page.map((row) => row.sku)).toEqual(["SYR-10"]);
  expect(await level(t, "SYR-10")).toEqual({ onHand: 4, reserved: 0 });

  await t.mutation(internal.skus.restore, { actor, skuId: created.skuId });
  expect(await onShop(t, "syringe-10-ml")).toBeNull();
  const restored = await t.query(api.skus.productDetail, {
    skuId: created.skuId,
  });
  expect(restored?.product.status).toBe("draft");
  expect(restored?.listingBlocks).toMatchObject([
    { block: "archived_or_draft" },
  ]);
  expect(await shopCount(t)).toEqual(start);

  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: created.skuId,
    changes: { status: "active" },
  });
  expect(await onShop(t, "syringe-10-ml")).toMatchObject({ retailPrice: 9.5 });
  expect(await shopCount(t)).toEqual({
    listed: start.listed + 1,
    inStock: start.inStock + 1,
  });
});

test("skus.setListing refreshes categories and searchText on every storefront", async () => {
  const t = await seeded();
  const gauze = await skuIdOf(t, "GAU-4X4-100");

  await t.mutation(internal.skus.setListing, {
    actor,
    skuId: gauze,
    categorySlugs: ["pharmacy"],
  });

  const northsideListing = await onShop(t, "gauze-sponges-4x4", "northside");
  expect(northsideListing?.categories).toEqual([
    { slug: "pharmacy", title: "Pharmacy" },
  ]);
  const northsideSearch = await t.query(api.storefronts.search, {
    storefrontSlug: "northside",
    query: "pharmacy",
    limit: 10,
    now: Date.now(),
  });
  expect(northsideSearch.map((item) => item.sku)).toContain("GAU-4X4-100");
});

test("pausing a client or storefront hides public queries immediately, converges listings to inactive, and unpausing restores them", async () => {
  const t = await seeded();
  const gauzeId = await skuIdOf(t, "GAU-4X4-100");
  const now = Date.now();

  async function publicSurface(storefrontSlug: string) {
    const [
      page,
      bySlug,
      byIds,
      searched,
      searchedPage,
      featured,
      sitemap,
      stats,
    ] = await Promise.all([
      t.query(api.storefronts.catalogPage, { storefrontSlug, now }),
      t.query(api.storefronts.getListingBySlug, {
        storefrontSlug,
        slug: "gauze-sponges-4x4",
        now,
      }),
      t.query(api.storefronts.getListingsByIds, {
        storefrontSlug,
        skuIds: [gauzeId],
        now,
      }),
      t.query(api.storefronts.search, {
        storefrontSlug,
        query: "gauze",
        limit: 10,
        now,
      }),
      t.query(api.storefronts.searchPage, {
        storefrontSlug,
        query: "gauze",
        cursor: null,
        now,
      }),
      t.query(api.storefronts.featured, { storefrontSlug, now }),
      t.query(api.storefronts.sitemapPage, {
        storefrontSlug,
        pageIndex: 0,
        pageSize: 50,
      }),
      t.query(api.storefronts.stats, { storefrontSlug }),
    ]);
    return {
      pageCount: page.products.length,
      total: page.total,
      bySlug,
      byIdsCount: byIds.length,
      searchCount: searched.length,
      searchPageCount: searchedPage.products.length,
      featuredCount: featured.length,
      sitemapCount: sitemap.length,
      stats,
    };
  }

  async function storedState(storefrontSlug: string) {
    return await t.run(async (ctx) => {
      const storefront = await ctx.db
        .query("storefronts")
        .withIndex("by_slug", (q) => q.eq("slug", storefrontSlug))
        .unique();
      const listings = storefront
        ? await ctx.db
            .query("storefrontListings")
            .withIndex("by_storefront", (q) =>
              q.eq("storefrontId", storefront._id),
            )
            .collect()
        : [];
      return {
        activeListings: listings.filter((listing) => listing.active).length,
        activeListingCount: storefront?.activeListingCount ?? 0,
        inStockListingCount: storefront?.inStockListingCount ?? 0,
      };
    });
  }

  const thsBefore = await storedState("ths");
  expect(thsBefore).toEqual({
    activeListings: 3,
    activeListingCount: 3,
    inStockListingCount: 3,
  });

  await t.mutation(internal.clients.upsert, {
    actor,
    slug: "ths",
    name: "Total Health Supply",
    status: "paused",
    listsOtc: true,
    listsProviderOnly: true,
    hideSupplierIdentity: false,
  });

  expect(await publicSurface("ths")).toEqual({
    pageCount: 0,
    total: 0,
    bySlug: null,
    byIdsCount: 0,
    searchCount: 0,
    searchPageCount: 0,
    featuredCount: 0,
    sitemapCount: 0,
    stats: { listingCount: 0, inStockCount: 0, brandCount: 0 },
  });
  expect(
    (await t.query(api.skus.productDetail, { skuId: gauzeId }))?.listingBlocks,
  ).toEqual([
    { block: "paused", message: "The storefront or its client is paused." },
  ]);
  const staffBeforeConverge = await t.query(api.storefronts.manageCatalogPage, {
    storefrontSlug: "ths",
    now,
  });
  expect(staffBeforeConverge.products).toHaveLength(3);

  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await storedState("ths")).toEqual({
    activeListings: 0,
    activeListingCount: 0,
    inStockListingCount: 0,
  });
  expect(await brandCount(t, "ths")).toBe(0);

  await t.mutation(internal.clients.upsert, {
    actor,
    slug: "ths",
    name: "Total Health Supply",
    status: "active",
    listsOtc: true,
    listsProviderOnly: true,
    hideSupplierIdentity: false,
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await storedState("ths")).toEqual(thsBefore);
  expect(await onShop(t, "gauze-sponges-4x4")).toMatchObject({
    sku: "GAU-4X4-100",
    retailPrice: 6.5,
  });
  expect(
    (await t.query(api.skus.productDetail, { skuId: gauzeId }))?.listingBlocks,
  ).toEqual([]);

  await t.mutation(api.storefronts.upsert, {
    slug: "ths",
    name: "THS website",
    clientSlug: "ths",
    status: "paused",
  });

  expect(await publicSurface("ths")).toEqual({
    pageCount: 0,
    total: 0,
    bySlug: null,
    byIdsCount: 0,
    searchCount: 0,
    searchPageCount: 0,
    featuredCount: 0,
    sitemapCount: 0,
    stats: { listingCount: 0, inStockCount: 0, brandCount: 0 },
  });
  expect(
    (await t.query(api.skus.productDetail, { skuId: gauzeId }))?.listingBlocks,
  ).toEqual([
    { block: "paused", message: "The storefront or its client is paused." },
  ]);

  await t.mutation(api.storefronts.upsertListing, {
    storefrontSlug: "ths",
    sku: "GAU-4X4-100",
    retailPrice: 6.5,
    active: true,
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await storedState("ths")).toEqual({
    activeListings: 0,
    activeListingCount: 0,
    inStockListingCount: 0,
  });

  await t.mutation(api.storefronts.upsert, {
    slug: "ths",
    name: "THS website",
    clientSlug: "ths",
    status: "active",
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await storedState("ths")).toEqual(thsBefore);
  await t.mutation(api.storefronts.upsertListing, {
    storefrontSlug: "ths",
    sku: "GAU-4X4-100",
    retailPrice: 6.5,
    active: false,
  });
  expect(await onShop(t, "gauze-sponges-4x4")).toMatchObject({
    sku: "GAU-4X4-100",
    retailPrice: 6.5,
  });
});

test("setting a listed product's price to zero takes it off the shop", async () => {
  const t = await seeded();
  const start = await shopCount(t);
  const gauze = await skuIdOf(t, "GAU-4X4-100");
  await t.mutation(internal.skus.setListing, {
    actor,
    skuId: gauze,
    retailPrice: 0,
  });
  expect(await onShop(t, "gauze-sponges-4x4")).toBeNull();
  expect(
    (await t.query(api.skus.productDetail, { skuId: gauze }))?.listingBlocks,
  ).toMatchObject([{ block: "missing_price" }]);
  expect(await shopCount(t)).toEqual({
    listed: start.listed - 1,
    inStock: start.inStock - 1,
  });
});

test("a client storefront shows only what its client is offered, and staff prices on other SKUs stay hidden", async () => {
  const t = await seeded();
  const gauze = await skuIdOf(t, "GAU-4X4-100");
  await t.run(async (ctx) => ctx.db.patch(gauze, { wooRetailPrice: 5 }));
  await t.mutation(internal.clients.upsert, {
    actor,
    slug: "otc-clinic",
    name: "OTC Clinic",
    listsOtc: true,
    listsProviderOnly: false,
    hideSupplierIdentity: true,
  });
  await t.mutation(api.storefronts.upsert, {
    slug: "otc-shop",
    name: "OTC Clinic shop",
    clientSlug: "otc-clinic",
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(await onShop(t, "gauze-sponges-4x4", "otc-shop")).toMatchObject({
    sku: "GAU-4X4-100",
    retailPrice: 5,
  });
  expect(await onShop(t, "nitrile-exam-gloves-300", "otc-shop")).toBeNull();
  await t.mutation(api.storefronts.upsertListing, {
    storefrontSlug: "otc-shop",
    sku: "GLV-NIT-300",
    retailPrice: 11,
  });
  await t.mutation(api.storefronts.upsertListing, {
    storefrontSlug: "otc-shop",
    sku: "LIDO-2-50",
    retailPrice: 30,
  });
  expect(await onShop(t, "nitrile-exam-gloves-300", "otc-shop")).toMatchObject({
    retailPrice: 11,
  });
  expect(
    await onShop(t, "lidocaine-2-epinephrine-50ml", "otc-shop"),
  ).toBeNull();
  expect(await onShop(t, "lidocaine-2-epinephrine-50ml")).toMatchObject({
    sku: "LIDO-2-50",
  });
  expect(await shopCount(t, "otc-shop")).toEqual({ listed: 2, inStock: 2 });

  await t.mutation(internal.clients.upsert, {
    actor,
    slug: "otc-clinic",
    name: "OTC Clinic",
    listsOtc: true,
    listsProviderOnly: true,
    hideSupplierIdentity: true,
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(
    await onShop(t, "lidocaine-2-epinephrine-50ml", "otc-shop"),
  ).toMatchObject({ retailPrice: 30 });
  expect(await shopCount(t, "otc-shop")).toEqual({ listed: 3, inStock: 3 });
});

test("convergeListings applies the listing rule to every SKU, keeps storefront counts true, and a repeat changes nothing", async () => {
  const t = await seeded();
  await t.run(async (ctx) => {
    const ths = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "ths"))
      .unique();
    for (const [sku, patch] of [
      ["GAU-4X4-100", { active: false }],
      ["GLV-NIT-300", { active: true, retailPrice: 0 }],
    ] as const) {
      const row = await ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", sku))
        .unique();
      const listing = await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", ths!._id).eq("skuId", row!._id),
        )
        .unique();
      await ctx.db.patch(listing!._id, patch);
    }
    const listings = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront", (q) => q.eq("storefrontId", ths!._id))
      .collect();
    await ctx.db.patch(ths!._id, {
      activeListingCount: listings.filter((l) => l.active).length,
      inStockListingCount: listings.filter((l) => l.active && l.inStock).length,
    });
    for (let index = 0; index < 205; index += 1) {
      const n = String(index).padStart(3, "0");
      const distributionClass = index === 0 ? "unclassified" : "otc";
      const productId = await ctx.db.insert("products", {
        groupKey: `title:converge item ${n}::`,
        slug: `conv-${n}`,
        title: `Converge item ${n}`,
        brandSlug: "",
        distributionClass,
        status: "active",
        variantCount: 1,
      });
      await ctx.db.insert("skus", {
        sku: `CONV-${n}`,
        title: `Converge item ${n}`,
        slug: `conv-${n}`,
        productId,
        variantLabel: `CONV-${n}`,
        distributionClass,
        status: "active",
        wooRetailPrice: 7,
      });
    }
  });

  await t.mutation(internal.migrations.convergeListings, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(await onShop(t, "gauze-sponges-4x4")).toMatchObject({
    retailPrice: 6.5,
  });
  expect(await onShop(t, "nitrile-exam-gloves-300")).toBeNull();
  expect(await onShop(t, "conv-204")).toMatchObject({ retailPrice: 7 });
  expect(await onShop(t, "conv-204", "northside")).toMatchObject({
    retailPrice: 7,
  });
  expect(await onShop(t, "conv-000")).toBeNull();
  expect(await shopCount(t)).toEqual({ listed: 2 + 204, inStock: 2 });
  expect(await shopCount(t, "northside")).toEqual({
    listed: 3 + 204,
    inStock: 3,
  });

  const everything = () =>
    t.run(async (ctx) => ({
      storefronts: await ctx.db.query("storefronts").collect(),
      listings: await ctx.db.query("storefrontListings").collect(),
      brands: await ctx.db.query("brands").collect(),
    }));
  const once = await everything();
  await t.mutation(internal.migrations.convergeListings, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(await everything()).toEqual(once);
});

test("a photo upload replaces the old file and removal clears the uploaded and legacy photo", async () => {
  const t = await seeded();
  const skuId = await skuIdOf(t, "GLV-NIT-300");
  await t.run(async (ctx) =>
    ctx.db.patch(skuId, {
      imageUrl: "https://totalhealth.supply/wp-content/uploads/gloves.jpg",
    }),
  );
  const first = await uploaded(t, "one", "image/png");
  await t.mutation(internal.skus.attachPhoto, {
    actor,
    skuId,
    storageId: first,
  });
  const second = await uploaded(t, "two", "image/webp");
  const attached = await t.mutation(internal.skus.attachPhoto, {
    actor,
    skuId,
    storageId: second,
  });
  if (attached.kind !== "attached") throw new Error("photo rejected");
  expect(await t.run(async (ctx) => ctx.db.system.get(first))).toBeNull();
  const listing = await t.query(api.storefronts.getListingBySlug, {
    storefrontSlug: "ths",
    slug: "nitrile-exam-gloves-300",
    now: Date.now(),
  });
  expect(listing?.imageUrl).toBe(attached.url);

  const text = await uploaded(t, "x", "text/plain");
  expect(
    await t.mutation(internal.skus.attachPhoto, {
      actor,
      skuId,
      storageId: text,
    }),
  ).toMatchObject({ kind: "rejected" });
  expect(await t.run(async (ctx) => ctx.db.system.get(text))).toBeNull();

  await t.mutation(internal.skus.removePhoto, { actor, skuId });
  const after = await t.query(api.storefronts.getListingBySlug, {
    storefrontSlug: "ths",
    slug: "nitrile-exam-gloves-300",
    now: Date.now(),
  });
  expect(after?.imageUrl).toBeNull();
});

test("the product list pages past 200 rows and searches by name and SKU prefix on the server", async () => {
  const t = await seeded();
  await t.run(async (ctx) => {
    for (let index = 0; index < 250; index += 1) {
      const n = String(index).padStart(3, "0");
      await ctx.db.insert("skus", {
        sku: `BULK-${n}`,
        title: index === 237 ? "Hemostat forceps curved" : `Bulk item ${n}`,
        slug: `bulk-${n}`,
        distributionClass: "otc",
        status: "active",
      });
    }
  });
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let pages = 0; pages < 10; pages += 1) {
    const page: {
      page: Array<{ sku: string }>;
      isDone: boolean;
      continueCursor: string;
    } = await t.query(api.skus.productsPage, {
      paginationOpts: { numItems: 100, cursor },
    });
    for (const row of page.page) seen.add(row.sku);
    if (page.isDone) break;
    cursor = page.continueCursor;
  }
  expect(seen.size).toBe(253);

  const byName = await t.query(api.skus.productsPage, {
    search: "hemostat",
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(byName.page.map((row) => row.sku)).toEqual(["BULK-237"]);
  const bySku = await t.query(api.skus.productsPage, {
    search: "BULK-24",
    searchBy: "sku",
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(bySku.page.map((row) => row.sku)).toEqual(
    Array.from({ length: 10 }, (_, i) => `BULK-24${i}`),
  );
});

async function productSkus(
  t: Tester,
  filters: Omit<FunctionArgs<typeof api.skus.productsPage>, "paginationOpts">,
): Promise<string[]> {
  const skus: string[] = [];
  let cursor: string | null = null;
  for (let pages = 0; pages < 50; pages += 1) {
    const page: {
      page: Array<{ sku: string }>;
      isDone: boolean;
      continueCursor: string;
    } = await t.query(api.skus.productsPage, {
      ...filters,
      paginationOpts: { numItems: 5, cursor },
    });
    skus.push(...page.page.map((row) => row.sku));
    if (page.isDone) return skus.filter((sku) => sku.startsWith("FLT-")).sort();
    cursor = page.continueCursor;
  }
  throw new Error("product list did not finish");
}

test("the product list filters by website, stock, category, distribution, and photo across pages", async () => {
  const t = await seeded();
  async function make(
    sku: string,
    distributionClass: "otc" | "provider_only",
    changes = {},
  ) {
    const created = await t.mutation(internal.skus.createProduct, {
      actor,
      sku,
      title: `Filter item ${sku}`,
      distributionClass,
      changes,
    });
    return created.skuId;
  }
  const live = await make("FLT-1", "otc");
  await t.mutation(internal.skus.setListing, {
    actor,
    skuId: live,
    retailPrice: 5,
    categorySlugs: ["wound-care"],
  });
  await setStock(t, "FLT-1", 10);
  const pictured = await make("FLT-2", "provider_only");
  await t.run(async (ctx) =>
    ctx.db.patch(pictured, { imageUrl: "https://example.com/flt-2.jpg" }),
  );
  await make("FLT-3", "otc", { lowStockThreshold: 3 });
  await setStock(t, "FLT-3", 2);
  await make("FLT-4", "otc", { status: "draft" });

  expect(await productSkus(t, {})).toEqual(["FLT-1", "FLT-2", "FLT-3"]);
  expect(await productSkus(t, { view: "all" })).toEqual([
    "FLT-1",
    "FLT-2",
    "FLT-3",
    "FLT-4",
  ]);
  expect(await productSkus(t, { website: "listed" })).toEqual(["FLT-1"]);
  expect(await productSkus(t, { website: "hidden" })).toEqual([
    "FLT-2",
    "FLT-3",
  ]);
  expect(await productSkus(t, { stock: "in_stock" })).toEqual([
    "FLT-1",
    "FLT-3",
  ]);
  expect(await productSkus(t, { stock: "low" })).toEqual(["FLT-3"]);
  expect(await productSkus(t, { stock: "out" })).toEqual(["FLT-2"]);
  expect(await productSkus(t, { category: "wound-care" })).toEqual(["FLT-1"]);
  expect(await productSkus(t, { distribution: "provider_only" })).toEqual([
    "FLT-2",
  ]);
  expect(await productSkus(t, { photo: "with" })).toEqual(["FLT-2"]);
  expect(
    await productSkus(t, { stock: "in_stock", website: "hidden" }),
  ).toEqual(["FLT-3"]);
  expect(
    await productSkus(t, {
      search: "FLT-",
      searchBy: "sku",
      stock: "out",
      view: "all",
    }),
  ).toEqual(["FLT-2", "FLT-4"]);
  expect(await productSkus(t, { category: "no-such-category" })).toEqual([]);
});

test("catalog import changes only filled columns, leaves new products hidden until priced, and never touches stock", async () => {
  const t = await seeded();
  const glovesId = await skuIdOf(t, "GLV-NIT-300");
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: glovesId,
    changes: { qboItemId: "501", description: "Keep me" },
  });
  const stockBefore = await level(t, "GLV-NIT-300");
  const result = await t.mutation(internal.skus.importRows, {
    actor,
    rows: [
      { line: 2, sku: "GLV-NIT-300", brand: "NewBrand" },
      { line: 3, sku: "NEW-1", title: "New thing", distributionClass: "otc" },
    ],
  });
  expect(result).toEqual({ kind: "imported", created: 1, updated: 1 });
  const gloves = await t.query(api.skus.productDetail, { skuId: glovesId });
  expect(gloves?.product).toMatchObject({
    brand: "NewBrand",
    qboItemId: "501",
    description: "Keep me",
    title: "Nitrile exam gloves, 300/box",
  });
  expect(await level(t, "GLV-NIT-300")).toEqual(stockBefore);
  const created = await t.query(api.skus.productDetail, {
    skuId: await skuIdOf(t, "NEW-1"),
  });
  expect(created?.listing).toEqual({ listed: false, retailPrice: 0 });

  const failed = await refused(
    t.mutation(internal.skus.importRows, {
      actor,
      rows: [
        { line: 2, sku: "NEW-2", title: "Fine" },
        { line: 3, sku: "NEW-3" },
      ],
    }),
  );
  expect(failed).toBe("import_row");
  expect(
    await t.run(async (ctx) =>
      ctx.db
        .query("skus")
        .withIndex("by_sku", (q) => q.eq("sku", "NEW-2"))
        .unique(),
    ),
  ).toBeNull();
});

test("a product's cost rounds to cents, clears with null, refuses a bad amount, and survives an import", async () => {
  const t = await seeded();
  const glovesId = await skuIdOf(t, "GLV-NIT-300");
  const costOf = async () => (await t.run((ctx) => ctx.db.get(glovesId)))?.cost;
  const setCost = (cost: number | null) =>
    t.mutation(internal.skus.setCost, { actor, skuId: glovesId, cost });

  await setCost(4.256);
  expect(await costOf()).toBe(4.26);
  await t.mutation(internal.skus.importRows, {
    actor,
    rows: [{ line: 2, sku: "GLV-NIT-300", title: "Renamed gloves", brand: "NewBrand" }],
  });
  expect(await costOf()).toBe(4.26);
  expect(await refused(setCost(-1))).toBe("invalid_number");
  expect(await refused(setCost(Number.NaN))).toBe("invalid_number");
  expect(await costOf()).toBe(4.26);
  await setCost(0);
  expect(await costOf()).toBe(0);
  await setCost(null);
  expect(await costOf()).toBeUndefined();
});

test("an unpaid order reserves its ship quantity but opens no purchasing task and no ShipStation job", async () => {
  const t = await seeded();
  await setStock(t, "GAU-4X4-100", 1);
  await weigh(t, "GAU-4X4-100", 3);
  const orderId = await manual(t, "NS-1", [
    { sku: "GAU-4X4-100", quantity: 3 },
  ]);
  const unpaid = await detail(t, orderId);
  expect(unpaid.lines[0]).toMatchObject({ reserved: 1, unmet: 2, task: null });
  expect(unpaid.view.queue).toBe("awaiting_payment");
  expect((await jobs(t)).shipstation).toHaveLength(0);
  expect(
    await refused(
      t.mutation(internal.fulfillment.confirmPayment, {
        actor,
        orderId,
        note: " ",
      }),
    ),
  ).toBe("note_required");

  await setStock(t, "GAU-4X4-100", 2);
  expect(
    await t.mutation(internal.fulfillment.confirmPayment, {
      actor,
      orderId,
      note: "Check 1042 cleared",
    }),
  ).toEqual({ kind: "paid" });
  expect(
    await t.mutation(internal.fulfillment.confirmPayment, {
      actor,
      orderId,
      note: "again",
    }),
  ).toEqual({ kind: "already_paid" });
  const paid = await detail(t, orderId);
  expect(paid.lines[0]).toMatchObject({ reserved: 2, unmet: 1 });
  expect(paid.lines[0]?.task).toMatchObject({ quantity: 1, status: "open" });
  const tasks = await t.run(async (ctx) =>
    ctx.db.query("procurementTasks").collect(),
  );
  expect(tasks).toHaveLength(1);
  expect(paid.view.queue).toBe("awaiting_stock");
  expect((await jobs(t)).shipstation).toHaveLength(0);
  expect(await level(t, "GAU-4X4-100")).toEqual({ onHand: 2, reserved: 2 });
});

test("a delivery replays by reference, conflicts on changed contents, and fills the oldest paid demand", async () => {
  const t = await seeded();
  await setStock(t, "LIDO-2-50", 0);
  await weigh(t, "LIDO-2-50", 2);
  const older = (
    await checkout(t, "pay_old", [{ sku: "LIDO-2-50", quantity: 3 }])
  ).fulfillment;
  const newer = (
    await checkout(t, "pay_new", [{ sku: "LIDO-2-50", quantity: 2 }])
  ).fulfillment;
  const unpaid = await manual(t, "NS-UNPAID", [
    { sku: "LIDO-2-50", quantity: 5 },
  ]);
  if (older.kind !== "accepted" || newer.kind !== "accepted")
    throw new Error("checkouts were held");

  const delivery = {
    actor,
    reference: "PO-77",
    supplier: "Hospira",
    lines: [{ sku: "LIDO-2-50", quantity: 2, unitCost: 0 }],
  };
  const posted = await t.mutation(internal.inventory.postReceipt, delivery);
  expect(posted).toMatchObject({
    kind: "posted",
    units: 2,
    allocations: [{ externalOrderId: "pay_old", quantity: 2 }],
  });
  const partial = await detail(t, older.orderId);
  expect(partial.lines[0]).toMatchObject({ reserved: 2, unmet: 1 });
  expect(partial.lines[0]?.task).toMatchObject({
    status: "open",
    quantity: 3,
    receivedQty: 2,
  });

  const replay = await t.mutation(internal.inventory.postReceipt, delivery);
  expect(replay).toMatchObject({
    kind: "replayed",
    receiptId: posted.receiptId,
    units: 2,
  });
  expect(await level(t, "LIDO-2-50")).toEqual({ onHand: 2, reserved: 2 });
  const conflict = await t.mutation(internal.inventory.postReceipt, {
    ...delivery,
    lines: [{ sku: "LIDO-2-50", quantity: 3, unitCost: 0 }],
  });
  expect(conflict).toEqual({ kind: "conflict", receiptId: posted.receiptId });
  expect(await level(t, "LIDO-2-50")).toEqual({ onHand: 2, reserved: 2 });
  const receiptLine = await t.run(async (ctx) =>
    ctx.db.query("receiptLines").first(),
  );
  expect(receiptLine?.unitCost).toBe(0);

  await t.mutation(internal.inventory.postReceipt, {
    actor,
    reference: "PO-78",
    lines: [{ sku: "LIDO-2-50", quantity: 10 }],
  });
  const unknownCost = await t.run(async (ctx) =>
    ctx.db.query("receiptLines").collect(),
  );
  expect(unknownCost[1]?.unitCost).toBeUndefined();
  const filled = await detail(t, older.orderId);
  expect(filled.lines[0]?.task).toMatchObject({
    status: "received",
    receivedQty: 3,
  });
  expect(filled.view.queue).toBe("ready_to_send");
  expect((await detail(t, newer.orderId)).view.queue).toBe("ready_to_send");
  expect((await detail(t, unpaid)).lines[0]).toMatchObject({
    reserved: 0,
    unmet: 5,
  });
  expect(await level(t, "LIDO-2-50")).toEqual({ onHand: 12, reserved: 5 });
  expect((await jobs(t)).shipstation.map((job) => job.state.kind)).toEqual([
    "queued",
    "queued",
  ]);
  expect(
    await refused(
      t.mutation(internal.inventory.postReceipt, {
        actor,
        reference: "PO-79",
        lines: Array(201).fill({ sku: "LIDO-2-50", quantity: 1 }),
      }),
    ),
  ).toBe("too_many_lines");
});

test("a count can reach zero or the reserved amount but never below what orders hold", async () => {
  const t = await seeded();
  await setStock(t, "GAU-4X4-100", 5);
  await manual(t, "NS-HOLD", [{ sku: "GAU-4X4-100", quantity: 3 }]);
  expect(
    await refused(
      t.mutation(internal.inventory.setCount, {
        actor,
        ...(await countTarget(t, "GAU-4X4-100")),
        onHand: 2,
        reason: "shelf count",
      }),
    ),
  ).toBe("below_reserved");
  expect(await level(t, "GAU-4X4-100")).toEqual({ onHand: 5, reserved: 3 });
  await setStock(t, "GAU-4X4-100", 3);
  expect(await level(t, "GAU-4X4-100")).toEqual({ onHand: 3, reserved: 3 });
  await setStock(t, "LIDO-2-50", 0);
  expect(await level(t, "LIDO-2-50")).toEqual({ onHand: 0, reserved: 0 });
  expect(
    await refused(
      t.mutation(internal.inventory.setCount, {
        actor,
        ...(await countTarget(t, "LIDO-2-50")),
        onHand: 1.5,
        reason: "x",
      }),
    ),
  ).toBe("invalid_quantity");
});

function shipstationEnv() {
  vi.stubEnv("SHIPSTATION_API_KEY", "ss-key");
  vi.stubEnv("SHIPSTATION_WAREHOUSE_ID", "se-1");
  vi.stubEnv("SHIPSTATION_API_URL", "https://ss.test");
}

async function readyOrder(t: Tester, paymentId = "pay_ready") {
  await weigh(t, "GLV-NIT-300", 16);
  const result = await checkout(t, paymentId, [
    { sku: "GLV-NIT-300", quantity: 2 },
  ]);
  if (result.fulfillment.kind !== "accepted") throw new Error("held");
  const job = (await jobs(t)).shipstation.find(
    (row) =>
      row.orderId ===
      (result.fulfillment as { orderId: Id<"fulfillmentOrders"> }).orderId,
  );
  if (!job) throw new Error("no job");
  return { orderId: result.fulfillment.orderId, jobId: job._id };
}

test("a ShipStation timeout is looked up by external id, so one shipment is created with one POST", async () => {
  const t = await seeded();
  shipstationEnv();
  const { orderId, jobId } = await readyOrder(t);
  const calls: Array<{ method: string; url: string; body?: string }> = [];
  const replies: Array<() => Response> = [
    () => {
      throw new DOMException("timed out", "TimeoutError");
    },
    () =>
      new Response(JSON.stringify({ shipment_id: "se-900" }), { status: 200 }),
  ];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({
      method: init.method ?? "GET",
      url,
      body: init.body as string | undefined,
    });
    const next = replies.shift();
    if (!next) throw new Error("unexpected ShipStation call");
    return next();
  });
  await t.action(internal.shipstation.deliver, { jobId });
  expect((await detail(t, orderId)).job?.state.kind).toBe("unknown");
  await t.action(internal.shipstation.deliver, { jobId });
  expect(calls.map((call) => call.method)).toEqual(["POST", "GET"]);
  expect(calls[1]?.url).toBe(
    `https://ss.test/v2/shipments/external_shipment_id/${encodeURIComponent("ths-pay_ready")}`,
  );
  const body = JSON.parse(calls[0]?.body ?? "{}");
  expect(body.shipments[0]).toMatchObject({
    external_shipment_id: "ths-pay_ready",
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });
  expect(body.shipments[0].packages[0].weight).toEqual({
    value: 32,
    unit: "ounce",
  });
  const after = await detail(t, orderId);
  expect(after.job?.state).toMatchObject({
    kind: "created",
    shipmentId: "se-900",
  });
  expect(after.view.queue).toBe("in_shipstation");
  await t.action(internal.shipstation.deliver, { jobId });
  expect(calls).toHaveLength(2);
});

test("a lookup that finds nothing sends again under the same external id", async () => {
  const t = await seeded();
  shipstationEnv();
  const { jobId } = await readyOrder(t);
  await t.run(async (ctx) =>
    ctx.db.patch(jobId, {
      state: { kind: "unknown", attempt: 1, since: Date.now() },
      attempts: 1,
    }),
  );
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url}`);
    if (init.method === "GET") return new Response("{}", { status: 404 });
    const sent = JSON.parse(String(init.body));
    expect(sent.shipments[0].external_shipment_id).toBe("ths-pay_ready");
    return new Response(
      JSON.stringify({
        has_errors: false,
        shipments: [{ shipment_id: "se-901" }],
      }),
      { status: 200 },
    );
  });
  await t.action(internal.shipstation.deliver, { jobId });
  expect(calls).toEqual([
    `GET https://ss.test/v2/shipments/external_shipment_id/ths-pay_ready`,
    "POST https://ss.test/v2/shipments",
  ]);
  expect((await jobs(t)).shipstation[0]?.state).toMatchObject({
    kind: "created",
    shipmentId: "se-901",
  });
});

test("an expired lease becomes a lookup and a stale attempt cannot settle the job", async () => {
  const t = await seeded();
  const { jobId } = await readyOrder(t);
  const first = await t.mutation(internal.shipstation.claim, { jobId });
  expect(first.kind).toBe("create");
  expect(await t.mutation(internal.shipstation.claim, { jobId })).toEqual({
    kind: "skip",
    reason: "sending",
  });
  vi.setSystemTime(Date.now() + 61_000);
  const second = await t.mutation(internal.shipstation.claim, { jobId });
  expect(second).toMatchObject({
    kind: "lookup",
    attempt: 2,
    externalShipmentId: "ths-pay_ready",
  });
  if (first.kind !== "create") throw new Error("no first claim");
  expect(
    await t.mutation(internal.shipstation.settle, {
      jobId,
      attempt: first.attempt,
      outcome: { kind: "created", shipmentId: "late" },
    }),
  ).toBe("stale");
  expect((await jobs(t)).shipstation[0]?.state.kind).toBe("sending");
});

test("missing weights hold the send with a named exception until staff add one", async () => {
  const t = await seeded();
  const result = await checkout(t, "pay_noweight", [
    { sku: "GAU-4X4-100", quantity: 1 },
  ]);
  if (result.fulfillment.kind !== "accepted") throw new Error("held");
  const held = await detail(t, result.fulfillment.orderId);
  expect(held.view).toMatchObject({
    queue: "exception",
    exception: { kind: "missing_measurements" },
  });
  expect((await jobs(t)).shipstation).toHaveLength(0);
  await weigh(t, "GAU-4X4-100", 4);
  expect(
    await t.mutation(internal.shipstation.retrySend, {
      actor,
      orderId: result.fulfillment.orderId,
    }),
  ).toEqual({ kind: "already_queued" });
  expect((await jobs(t)).shipstation).toHaveLength(1);
});

test("a label records tracking without touching stock; dispatch consumes once", async () => {
  const t = await seeded();
  const { orderId, jobId } = await readyOrder(t);
  await t.run(async (ctx) =>
    ctx.db.patch(jobId, {
      state: { kind: "created", shipmentId: "se-1", at: Date.now() },
    }),
  );
  const before = await level(t, "GLV-NIT-300");
  const labels = await t.mutation(internal.shipstation.recordLabels, {
    labels: [
      {
        orderKey: "ths-pay_ready",
        trackingNumber: "1Z999",
        carrierCode: "ups",
        shipstationShipmentId: "se-1",
      },
    ],
  });
  expect(labels).toEqual({ applied: 1, unmatched: 0 });
  expect(await level(t, "GLV-NIT-300")).toEqual(before);
  const labelled = await detail(t, orderId);
  expect(labelled.order.status).not.toBe("shipped");
  expect(labelled.view.queue).toBe("label_created");

  expect(
    await t.mutation(internal.fulfillment.markDispatched, { actor, orderId }),
  ).toEqual({ kind: "dispatched" });
  expect(
    await t.mutation(internal.fulfillment.markDispatched, { actor, orderId }),
  ).toEqual({ kind: "already_dispatched" });
  expect(await level(t, "GLV-NIT-300")).toEqual({
    onHand: (before.onHand ?? 0) - 2,
    reserved: (before.reserved ?? 0) - 2,
  });
  const qbo = (await jobs(t)).qbo.filter(
    (job) => job.source.kind === "dispatch",
  );
  expect(qbo).toHaveLength(1);
  expect(qbo[0]?.lines[0]?.qtyDiff).toBe(-2);
});

test("a paid manual order can dispatch without a ShipStation job", async () => {
  const t = await seeded();
  const sku = "GAU-4X4-100";
  const orderId = await manual(t, "MANUAL-SHIP", [{ sku, quantity: 1 }]);
  await t.mutation(internal.fulfillment.confirmPayment, {
    actor,
    orderId,
    note: "Wire received",
  });
  expect((await detail(t, orderId)).job).toBeNull();
  const before = await level(t, sku);
  expect(
    await t.mutation(internal.fulfillment.markDispatched, { actor, orderId }),
  ).toEqual({ kind: "dispatched" });
  expect(await level(t, sku)).toEqual({
    onHand: (before.onHand ?? 0) - 1,
    reserved: (before.reserved ?? 0) - 1,
  });
});

test("cancelling after ShipStation created the shipment blocks dispatch and keeps the reservation until voided", async () => {
  const t = await seeded();
  const { orderId, jobId } = await readyOrder(t);
  await t.run(async (ctx) =>
    ctx.db.patch(jobId, {
      state: { kind: "created", shipmentId: "se-5", at: Date.now() },
    }),
  );
  const reserved = await level(t, "GLV-NIT-300");
  expect(
    await t.mutation(internal.fulfillment.cancel, { actor, orderId }),
  ).toEqual({ kind: "needs_shipstation_void" });
  expect(await level(t, "GLV-NIT-300")).toEqual(reserved);
  const waiting = await detail(t, orderId);
  expect(waiting.view).toMatchObject({
    queue: "exception",
    exception: { kind: "needs_shipstation_void" },
  });
  expect(waiting.order.status).not.toBe("cancelled");
  expect((await totals(t)).order.exception).toBe(1);

  await expect(
    t.mutation(internal.fulfillment.markDispatched, { actor, orderId }),
  ).rejects.toThrow(/needs_shipstation_void/);
  expect(await level(t, "GLV-NIT-300")).toEqual(reserved);
  expect((await detail(t, orderId)).order).toEqual(waiting.order);
  expect((await jobs(t)).qbo).toHaveLength(0);

  expect(
    await refused(
      t.mutation(internal.fulfillment.confirmVoided, {
        actor,
        orderId,
        note: "",
      }),
    ),
  ).toBe("note_required");
  expect(
    await t.mutation(internal.fulfillment.confirmVoided, {
      actor,
      orderId,
      note: "Voided se-5 in ShipStation",
    }),
  ).toEqual({ kind: "cancelled" });
  expect(await level(t, "GLV-NIT-300")).toEqual({
    onHand: reserved.onHand,
    reserved: (reserved.reserved ?? 0) - 2,
  });
  expect((await totals(t)).order.exception).toBe(0);

  const { orderId: inflight, jobId: inflightJob } = await readyOrder(
    t,
    "pay_inflight",
  );
  await t.run(async (ctx) =>
    ctx.db.patch(inflightJob, {
      state: { kind: "unknown", attempt: 1, since: Date.now() },
    }),
  );
  expect(
    await t.mutation(internal.fulfillment.cancel, { actor, orderId: inflight }),
  ).toEqual({ kind: "shipstation_in_flight" });
});

test("a historical dispatch during cancellation calls for review instead of a void", async () => {
  const t = await seeded();
  const { orderId } = await readyOrder(t);
  await t.run((ctx) =>
    ctx.db.patch(orderId, {
      status: "shipped",
      queue: "exception",
      exception: {
        kind: "needs_shipstation_void",
        message: "Void the shipment in ShipStation.",
        at: Date.now(),
      },
    }),
  );
  const { view } = await detail(t, orderId);
  expect(view.queue).toBe("exception");
  expect(view.exception?.message).toMatch(/dispatched.*lead/i);
});

test("voiding a shipment created after cancellation preserves the cancellation time and other reservations", async () => {
  const t = await seeded();
  const { orderId, jobId } = await readyOrder(t);
  const cancelledAt = Date.now();
  expect(
    await t.mutation(internal.fulfillment.cancel, { actor, orderId }),
  ).toEqual({ kind: "cancelled" });
  vi.setSystemTime(cancelledAt + 60_000);
  await readyOrder(t, "pay_other");
  const reserved = await level(t, "GLV-NIT-300");

  await t.run((ctx) =>
    ctx.db.patch(jobId, {
      state: { kind: "unknown", attempt: 1, since: cancelledAt },
      attempts: 1,
    }),
  );
  const claim = await t.mutation(internal.shipstation.claim, { jobId });
  if (claim.kind !== "lookup") throw new Error("expected a lookup");
  await t.mutation(internal.shipstation.settle, {
    jobId,
    attempt: claim.attempt,
    outcome: { kind: "created", shipmentId: "se-late" },
  });
  expect((await detail(t, orderId)).view).toMatchObject({
    queue: "exception",
    exception: { kind: "created_after_cancel" },
  });
  expect((await totals(t)).order.exception).toBe(1);

  const confirm = (note: string) =>
    t.mutation(internal.fulfillment.confirmVoided, { actor, orderId, note });
  await expect(confirm(" ")).rejects.toThrow(/note_required/);
  expect(await confirm("Voided se-late")).toEqual({ kind: "cancelled" });
  expect(await confirm("Retry")).toEqual({ kind: "already_cancelled" });
  expect(await detail(t, orderId)).toMatchObject({
    order: { status: "cancelled", queue: "cancelled", cancelledAt },
    view: { exception: null },
    job: {
      state: { kind: "withdrawn", note: "Voided in ShipStation: Voided se-late" },
    },
  });
  expect((await totals(t)).order.exception).toBe(0);
  expect(await level(t, "GLV-NIT-300")).toEqual(reserved);
});

test("a paid checkout with an unlisted line is kept as a held storefront order and recovered from Overview", async () => {
  const t = await seeded();
  const lido = await skuIdOf(t, "LIDO-2-50");
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: lido,
    changes: { status: "draft" },
  });
  const held = await checkout(t, "pay_held", [
    { sku: "LIDO-2-50", quantity: 1 },
  ]);
  expect(held.fulfillment).toEqual({ kind: "held", reason: "not_listed" });
  expect(
    await checkout(t, "pay_held", [{ sku: "LIDO-2-50", quantity: 1 }]),
  ).toEqual(held);
  expect((await totals(t)).checkout.held).toBe(1);
  const queue = await t.query(api.fulfillment.heldCheckoutsPage, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(queue.page).toMatchObject([
    { squarePaymentId: "pay_held", hold: { reason: "not_listed" } },
  ]);

  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: lido,
    changes: { status: "active" },
  });
  const retried = await t.mutation(internal.fulfillment.retryHeldCheckout, {
    actor,
    storefrontOrderId: held.storefrontOrderId,
  });
  expect(retried.fulfillment.kind).toBe("accepted");
  if (retried.fulfillment.kind !== "accepted") throw new Error("still held");
  const order = await detail(t, retried.fulfillment.orderId);
  expect(order.order).toMatchObject({
    paymentStatus: "paid",
    paymentEvidence: { kind: "square", paymentId: "pay_held" },
  });
  expect((await totals(t)).checkout.held).toBe(0);
});

test("overview totals are exact past list limits and stay uninitialized until the backfill finishes", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  expect((await t.query(api.overview.totals, {})).totals).toEqual({
    kind: "uninitialized",
  });
  await setStock(t, "GAU-4X4-100", 0);
  for (let index = 0; index < 210; index += 1)
    await manual(t, `BULK-${index}`, [{ sku: "GAU-4X4-100", quantity: 1 }]);
  const legacyOrder = await t.run(async (ctx) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "northside"))
      .unique();
    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", "GAU-4X4-100"))
      .unique();
    if (!storefront || !sku) throw new Error("seed missing");
    const orderId = await ctx.db.insert("fulfillmentOrders", {
      storefrontId: storefront._id,
      externalOrderId: "LEGACY-1",
      status: "received",
      ...shipTo,
      shipToCountry: "US",
      wholesaleTotal: 3.4,
      channel: "manual",
      paymentStatus: "unpaid",
      shipstationOrderId: "se-legacy",
      shipstationSync: "synced",
    });
    const lineId = await ctx.db.insert("fulfillmentLines", {
      orderId,
      skuId: sku._id,
      quantity: 1,
      wholesaleUnitPrice: 3.4,
      shipQty: 0,
      procureQty: 1,
    });
    await ctx.db.insert("procurementTasks", {
      orderId,
      lineId,
      skuId: sku._id,
      quantity: 1,
      status: "open",
    });
    return orderId;
  });
  expect((await detail(t, legacyOrder)).view).toMatchObject({
    queue: "exception",
    exception: { kind: "legacy_unpaid_sent" },
  });

  const dryTally: Record<string, number> = {};
  for (let cursor: string | null = null; ; ) {
    const page: {
      tally: Record<string, number>;
      isDone: boolean;
      continueCursor: string;
    } = await t.mutation(internal.migrations.backfillQueues, {
      phase: "orders",
      cursor,
    });
    for (const [queue, count] of Object.entries(page.tally))
      dryTally[queue] = (dryTally[queue] ?? 0) + count;
    if (page.isDone) break;
    cursor = page.continueCursor;
  }
  expect(dryTally).toEqual({ "exception:legacy_unpaid_sent": 1 });
  expect((await t.query(api.overview.totals, {})).totals).toEqual({
    kind: "uninitialized",
  });

  for (const phase of ["orders", "tasks", "checkouts"] as const) {
    let cursor: string | null = null;
    for (;;) {
      const page: { isDone: boolean; continueCursor: string } =
        await t.mutation(internal.migrations.backfillQueues, {
          phase,
          dryRun: false,
          cursor,
        });
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
  }
  await t.mutation(internal.migrations.finishBackfill, { dryRun: false });
  const counted = await totals(t);
  expect(counted.order.awaiting_payment).toBe(210);
  expect(counted.order.exception).toBe(1);
  expect(counted.task.open).toBe(1);
  const listed = await t.query(api.fulfillment.ordersPage, {
    queue: "awaiting_payment",
    paginationOpts: { numItems: 100, cursor: null },
  });
  expect(listed.page).toHaveLength(100);
  expect(listed.isDone).toBe(false);
});

test("purchasing refuses unpaid orders and dispatch refuses an order still waiting on stock", async () => {
  const t = await seeded();
  await setStock(t, "GAU-4X4-100", 0);
  const unpaid = await manual(t, "NS-LEGACY-TASK", [
    { sku: "GAU-4X4-100", quantity: 2 },
  ]);
  const legacyTask = await t.run(async (ctx) => {
    const line = await ctx.db
      .query("fulfillmentLines")
      .withIndex("by_order", (q) => q.eq("orderId", unpaid))
      .first();
    if (!line) throw new Error("no line");
    return await ctx.db.insert("procurementTasks", {
      orderId: unpaid,
      lineId: line._id,
      skuId: line.skuId,
      quantity: 2,
      status: "open",
    });
  });
  expect(
    await refused(
      t.mutation(internal.procurement.markOrdered, {
        actor,
        taskId: legacyTask,
      }),
    ),
  ).toBe("unpaid");
  expect((await detail(t, unpaid)).view.exception?.kind).toBe(
    "legacy_unpaid_task",
  );

  await t.mutation(internal.fulfillment.confirmPayment, {
    actor,
    orderId: unpaid,
    note: "wire received",
  });
  expect(
    await refused(
      t.mutation(internal.fulfillment.markDispatched, {
        actor,
        orderId: unpaid,
      }),
    ),
  ).toBe("not_reserved");
  expect(
    await t.mutation(internal.procurement.markOrdered, {
      actor,
      taskId: legacyTask,
    }),
  ).toEqual({ kind: "ordered" });
  expect(
    await t.run(async (ctx) => ctx.db.query("procurementTasks").collect()),
  ).toHaveLength(1);
});

test("a reservation during a count changes the minimum without invalidating the shelf total", async () => {
  const t = await seeded();
  const sku = "GAU-4X4-100";
  const count = { ...(await countTarget(t, sku)), actor, reason: "Aisle 2" };
  const orderId = await manual(t, "COUNT-HOLD", [{ sku, quantity: 4 }]);
  expect(
    await refused(t.mutation(internal.inventory.setCount, { ...count, onHand: 3 })),
  ).toBe("below_reserved");
  await t.mutation(internal.inventory.setCount, { ...count, onHand: 11 });
  expect(await level(t, sku)).toEqual({ onHand: 11, reserved: 4 });
  const next = await countTarget(t, sku);
  await t.mutation(internal.fulfillment.cancel, { actor, orderId });
  await t.mutation(internal.inventory.setCount, {
    ...next, actor, reason: "Second count", onHand: 10,
  });
  expect(await level(t, sku)).toEqual({ onHand: 10, reserved: 0 });
});

test("a stale physical count cannot undo a delivery or replay over a newer count", async () => {
  const t = await seeded();
  const sku = "GAU-4X4-100";
  const skuId = await skuIdOf(t, sku);
  const snapshot = () => t.query(api.inventory.stockForSku, { skuId });
  const original = await snapshot();
  const count = {
    actor,
    skuId,
    onHand: 179,
    reason: "Shelf count",
    expectedMovementId: original!.lastPhysicalMovementId,
  };
  await t.mutation(internal.inventory.postReceipt, {
    actor,
    reference: "IN-TRANSIT",
    lines: [{ sku, quantity: 5 }],
  });
  const writes = () =>
    t.run(async (ctx) => ({
      jobs: await ctx.db.query("qboStockJobs").collect(),
      movements: await ctx.db.query("inventoryMovements").collect(),
    }));
  const delivered = await writes();
  expect(await refused(t.mutation(internal.inventory.setCount, count))).toBe(
    "stale_count",
  );
  expect(await level(t, sku)).toEqual({ onHand: 185, reserved: 0 });
  expect(await writes()).toEqual(delivered);

  const fresh = {
    ...count,
    onHand: 180,
    expectedMovementId: (await snapshot())!.lastPhysicalMovementId,
  };
  await t.mutation(internal.inventory.setCount, fresh);
  const recorded = await writes();
  for (const stale of [count, fresh]) {
    expect(await refused(t.mutation(internal.inventory.setCount, stale))).toBe(
      "stale_count",
    );
  }
  expect(await level(t, sku)).toEqual({ onHand: 180, reserved: 0 });
  expect(await writes()).toEqual(recorded);
});

test("an unsafe delivery total cannot create a receipt or a posting job", async () => {
  const t = await seeded();
  const before = await jobs(t);
  const post = t.mutation(internal.inventory.postReceipt, {
    actor,
    reference: "UNSAFE-TOTAL",
    lines: [
      { sku: "GAU-4X4-100", quantity: Number.MAX_SAFE_INTEGER },
      { sku: "LIDO-2-50", quantity: 1 },
    ],
  });
  expect(await refused(post)).toBe("invalid_quantity");
  expect(await jobs(t)).toEqual(before);
  expect(await t.run((ctx) => ctx.db.query("receipts").first())).toBeNull();
});

test("corrections can reverse only the net quantity delivered for that SKU", async () => {
  const t = await seeded();
  const sku = "GAU-4X4-100";
  const skuId = await skuIdOf(t, sku);
  const { receiptId } = await t.mutation(internal.inventory.postReceipt, {
    actor,
    reference: "SHORT",
    lines: [
      { sku, quantity: 3 },
      { sku: "LIDO-2-50", quantity: 20 },
    ],
  });
  const correct = (correctionId: string, delta: number) =>
    t.mutation(internal.inventory.correctReceipt, {
      actor,
      skuId,
      receiptId,
      correctionId,
      delta,
      reason: "Checked slip",
    });
  await correct("SHORT-1", -2);
  const before = await level(t, sku);
  const postings = await jobs(t);
  expect(await refused(correct("SHORT-2", -2))).toBe("exceeds_receipt");
  expect(await level(t, sku)).toEqual(before);
  expect(await jobs(t)).toEqual(postings);
  await correct("SHORT-3", 1);
  await correct("SHORT-4", -2);
  await correct("SHORT-4", -2);
  expect(await level(t, sku)).toEqual({ onHand: 180, reserved: 0 });
  const detail = await t.query(api.inventory.receiptDetail, { receiptId });
  expect(detail?.lines[0]).toMatchObject({ sku, quantity: 3, netReceived: 0 });
  expect(detail?.lines[1]).toMatchObject({ quantity: 20, netReceived: 20 });
  expect(detail?.corrections.map((row) => row.reference)).toEqual([
    "SHORT-4",
    "SHORT-3",
    "SHORT-1",
  ]);
});

test("a delivery correction is its own audited movement and cannot take on-hand under reservations", async () => {
  const t = await seeded();
  await setStock(t, "LIDO-2-50", 0);
  const posted = await t.mutation(internal.inventory.postReceipt, {
    actor,
    reference: "PO-C",
    lines: [{ sku: "LIDO-2-50", quantity: 4 }],
  });
  if (posted.kind !== "posted") throw new Error("not posted");
  await manual(t, "NS-C", [{ sku: "LIDO-2-50", quantity: 3 }]);
  const skuId = await skuIdOf(t, "LIDO-2-50");
  expect(
    await refused(
      t.mutation(internal.inventory.correctReceipt, {
        actor,
        correctionId: "C-BROKEN-2",
        receiptId: posted.receiptId,
        skuId,
        delta: -2,
        reason: "two were broken",
      }),
    ),
  ).toBe("below_reserved");
  const corrected = await t.mutation(internal.inventory.correctReceipt, {
    actor,
    correctionId: "C-BROKEN-1",
    receiptId: posted.receiptId,
    skuId,
    delta: -1,
    reason: "one was broken",
  });
  expect(corrected).toMatchObject({
    before: { onHand: 4, reserved: 3 },
    after: { onHand: 3, reserved: 3 },
  });
  const history = await t.query(api.inventory.movementsPage, {
    skuId,
    paginationOpts: { numItems: 1, cursor: null },
  });
  expect(history.page[0]).toMatchObject({
    type: "adjust",
    delta: -1,
    receipt: { reference: "PO-C" },
    actorId: "user_staff",
  });
  expect(
    await refused(
      t.mutation(internal.inventory.correctReceipt, {
        actor,
        correctionId: "C-BLANK",
        receiptId: posted.receiptId,
        skuId,
        delta: 1,
        reason: "",
      }),
    ),
  ).toBe("note_required");
});

test("a rejected ShipStation send can be retried after staff fix its cause", async () => {
  const t = await seeded();
  await weigh(t, "GAU-4X4-100", 1);
  const accepted = await checkout(t, "RETRY-REJECTED", [
    { sku: "GAU-4X4-100", quantity: 1 },
  ]);
  if (accepted.fulfillment.kind !== "accepted")
    throw new Error("checkout held");
  const orderId = accepted.fulfillment.orderId;
  const [job] = (await jobs(t)).shipstation;
  if (!job) throw new Error("missing shipment job");
  const claimed = await t.mutation(internal.shipstation.claim, {
    jobId: job._id,
  });
  if (claimed.kind !== "create") throw new Error("expected create attempt");
  await t.mutation(internal.shipstation.settle, {
    jobId: job._id,
    attempt: claimed.attempt,
    outcome: { kind: "rejected", message: "Invalid warehouse id" },
  });
  expect(
    await t.mutation(internal.shipstation.retrySend, { actor, orderId }),
  ).toMatchObject({ kind: "queued" });
  expect((await detail(t, orderId)).job?.state.kind).toBe("queued");
});

test("recovering a legacy checkout attachment reuses its fulfillment and reservation", async () => {
  const t = await seeded();
  await setStock(t, "GAU-4X4-100", 10);
  const accepted = await checkout(t, "LEGACY-ATTACH-FAILURE", [
    { sku: "GAU-4X4-100", quantity: 1 },
  ]);
  if (accepted.fulfillment.kind !== "accepted")
    throw new Error("checkout held");
  const originalId = accepted.fulfillment.orderId;
  await t.run(async (ctx) => {
    await ctx.db.patch(accepted.storefrontOrderId, {
      fulfillmentOrderId: undefined,
      queue: "held",
      fulfillmentHold: {
        reason: "legacy_missing_fulfillment",
        detail: "Legacy attachment failed",
        at: Date.now(),
      },
    });
  });
  const recovered = await t.mutation(internal.fulfillment.retryHeldCheckout, {
    actor,
    storefrontOrderId: accepted.storefrontOrderId,
  });
  expect(recovered.fulfillment).toEqual({
    kind: "accepted",
    orderId: originalId,
  });
  const matches = await t.run(async (ctx) =>
    (await ctx.db.query("fulfillmentOrders").collect()).filter(
      (row) => row.externalOrderId === "LEGACY-ATTACH-FAILURE",
    ),
  );
  expect(matches).toHaveLength(1);
  expect((await level(t, "GAU-4X4-100")).reserved).toBe(1);
});

test("fixing a product weight updates the affected order queue and opens its shipment job", async () => {
  const t = await seeded();
  await weigh(t, "GAU-4X4-100", 0);
  const accepted = await checkout(t, "WEIGHT-FIX", [
    { sku: "GAU-4X4-100", quantity: 1 },
  ]);
  if (accepted.fulfillment.kind !== "accepted")
    throw new Error("checkout held");
  const orderId = accepted.fulfillment.orderId;
  expect((await detail(t, orderId)).view.queue).toBe("exception");
  await weigh(t, "GAU-4X4-100", 1);
  expect((await t.run(async (ctx) => ctx.db.get(orderId)))?.queue).toBe(
    "ready_to_send",
  );
  expect((await detail(t, orderId)).job?.state.kind).toBe("queued");
  const counters = await totals(t);
  expect(counters.order.exception).toBe(0);
  expect(counters.order.ready_to_send).toBe(1);
});

test("receipt correction retries return the original result and conflicting references never move stock", async () => {
  const t = await seeded();
  const posted = await t.mutation(internal.inventory.postReceipt, {
    actor,
    reference: "CORRECTION-RETRY",
    lines: [{ sku: "GAU-4X4-100", quantity: 3 }],
  });
  if (posted.kind !== "posted") throw new Error("not posted");
  const input = {
    actor,
    correctionId: "CORRECTION-1",
    receiptId: posted.receiptId,
    skuId: await skuIdOf(t, "GAU-4X4-100"),
    delta: -1,
    reason: "damaged in carton",
  };
  const first = await t.mutation(internal.inventory.correctReceipt, input);
  const after = await level(t, "GAU-4X4-100");
  expect(await t.mutation(internal.inventory.correctReceipt, input)).toEqual(
    first,
  );
  expect(
    await refused(
      t.mutation(internal.inventory.correctReceipt, { ...input, delta: -2 }),
    ),
  ).toBe("correction_conflict");
  expect(await level(t, "GAU-4X4-100")).toEqual(after);
});

test("a new THS product with a price accepts retail checkout with no publish step or wholesale client price", async () => {
  const t = await seeded();
  await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "NEW-STAFF",
    title: "New staff product",
    distributionClass: "otc",
    retailPrice: 10,
    changes: { weightOz: 1 },
  });
  const order = await checkout(t, "NEW-PRODUCT-CHECKOUT", [
    { sku: "NEW-STAFF", quantity: 1 },
  ]);
  expect(order.fulfillment.kind).toBe("accepted");
});

test("queue totals cannot be declared initialized while legacy rows remain uncounted", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  const created = await manual(t, "LEGACY-COUNT-GUARD", [
    { sku: "GAU-4X4-100", quantity: 1 },
  ]);
  await t.run(async (ctx) => ctx.db.patch(created, { queue: undefined }));
  expect(
    await t.mutation(internal.migrations.finishBackfill, { dryRun: false }),
  ).toMatchObject({ initialized: false, reason: "backfill_incomplete" });
  expect((await t.query(api.overview.totals, {})).totals.kind).toBe(
    "uninitialized",
  );
});

test("a zero-stock new product with a threshold appears in low stock", async () => {
  const t = await seeded();
  const { skuId } = await t.mutation(internal.skus.createProduct, {
    actor,
    sku: "LOW-NEW",
    title: "Threshold test",
    distributionClass: "otc",
  });
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId,
    changes: { lowStockThreshold: 2 },
  });
  const page = await t.query(api.inventory.stockPage, {
    view: "low",
    paginationOpts: { numItems: 50, cursor: null },
  });
  expect(
    page.page.some((row) => row.skuId === skuId && row.onHand === 0 && row.low),
  ).toBe(true);
});
