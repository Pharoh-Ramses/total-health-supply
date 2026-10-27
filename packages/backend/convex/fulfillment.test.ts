import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

const shipTo = {
  shipToName: "Ada Lovelace",
  shipToAddress1: "1 Market St",
  shipToCity: "San Francisco",
  shipToState: "CA",
  shipToPostcode: "94105",
};

async function setQbOnHand(
  t: { run: (fn: (ctx: any) => Promise<void>) => Promise<void> },
  sku: string,
  qbOnHand: number,
) {
  await t.run(async (ctx) => {
    const doc = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q: any) => q.eq("sku", sku))
      .unique();
    if (!doc) throw new Error(`Unknown SKU ${sku}`);
    await ctx.db.patch(doc._id, { qbOnHand });
  });
}

test("demo seed, client catalog, and white-label fulfillment", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  const now = Date.now();
  const catalog = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "northside",
    now,
    page: 1,
    pageSize: 48,
    sort: "title-asc",
    includeWholesale: true,
  });
  const gloves = catalog.products.find((row) => row.sku === "GLV-NIT-300");
  expect(gloves).toMatchObject({
    wholesalePrice: 9.1,
    retailPrice: 14.99,
  });
  expect(gloves?.advertisedPrice).toBe(14.99);
  expect(gloves?.categories.some((category) => category.slug === "wound-care")).toBe(
    true,
  );

  const thsCatalog = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    now,
    page: 1,
    pageSize: 48,
    sort: "title-asc",
    includeWholesale: true,
  });
  const thsGloves = thsCatalog.products.find((row) => row.sku === "GLV-NIT-300");
  expect(thsGloves?.advertisedPrice).toBeCloseTo(11.57, 1);

  const stats = await t.query(api.storefronts.stats, { storefrontSlug: "ths" });
  expect(stats.listingCount).toBe(3);
  expect(stats.brandCount).toBe(2);

  const woundCare = await t.query(api.storefronts.catalogPage, {
    storefrontSlug: "ths",
    now,
    categorySlug: "wound-care",
    page: 1,
    pageSize: 48,
    sort: "title-asc",
  });
  expect(woundCare.products.map((row) => row.sku)).toEqual([
    "GAU-4X4-100",
    "GLV-NIT-300",
  ]);

  const department = await t.query(api.categories.getBySlug, {
    slug: "wound-care",
  });
  expect(department).toMatchObject({
    title: "Wound Care",
    productCount: 2,
  });

  const channels = await t.query(api.channels.eligibleSkus, {});
  const amazon = channels.find((row) => row.slug === "amazon");
  expect(amazon?.eligibleSkus).toContain("GLV-NIT-300");
  expect(amazon?.eligibleSkus).not.toContain("LIDO-2-50");
  expect(amazon?.adapterOwner).toBe("unassigned");

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-1001",
    shipToName: "Ada Lovelace",
    shipToAddress1: "1 Market St",
    shipToCity: "San Francisco",
    shipToState: "CA",
    shipToPostcode: "94105",
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });

  const replay = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-1001",
    shipToName: "Ada Lovelace",
    shipToAddress1: "1 Market St",
    shipToCity: "San Francisco",
    shipToState: "CA",
    shipToPostcode: "94105",
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });
  expect(replay).toBe(orderId);

  const afterReserve = await t.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterReserve?.reserved).toBe(2);
  expect(afterReserve?.available).toBe(418);

  await t.mutation(api.fulfillment.ship, { orderId });
  const afterShip = await t.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterShip?.onHand).toBe(418);
  expect(afterShip?.reserved).toBe(0);
});

test("qbOnHand covering the line reserves shipQty and ship does not reduce it again", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-COVER",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });

  const replay = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-COVER",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });
  expect(replay).toBe(orderId);

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order).toMatchObject({
    status: "reserved",
    channel: "manual",
    paymentStatus: "unpaid",
    wholesaleTotal: 18.2,
    sellTotal: 18.2,
  });
  expect(order?.lines).toMatchObject([
    {
      sku: "GLV-NIT-300",
      title: "Nitrile exam gloves, 300/box",
      quantity: 2,
      shipQty: 2,
      procureQty: 0,
      qbOnHandAtOrder: 420,
      sellUnitPrice: 9.1,
      wholesaleUnitPrice: 9.1,
    },
  ]);
  expect(order?.procurementTasks).toHaveLength(0);

  const afterReserve = await t.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterReserve).toMatchObject({ onHand: 420, reserved: 2, available: 418 });
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(418);

  await t.mutation(api.fulfillment.ship, { orderId });
  const afterShip = await t.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterShip).toMatchObject({ onHand: 418, reserved: 0, available: 418 });
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(418);
});

test("qbOnHand 0 creates an open procurement task and does not reserve", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  await setQbOnHand(t, "GLV-NIT-300", 0);

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-PROCURE",
    ...shipTo,
    channel: "ths",
    paymentStatus: "paid",
    items: [{ sku: "GLV-NIT-300", quantity: 4, sellUnitPrice: 12.5 }],
  });

  const replay = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-PROCURE",
    ...shipTo,
    channel: "ths",
    paymentStatus: "paid",
    items: [{ sku: "GLV-NIT-300", quantity: 4, sellUnitPrice: 12.5 }],
  });
  expect(replay).toBe(orderId);

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order).toMatchObject({
    status: "received",
    channel: "ths",
    paymentStatus: "paid",
    sellTotal: 50,
    wholesaleTotal: 36.4,
  });
  expect(order?.lines[0]).toMatchObject({
    quantity: 4,
    shipQty: 0,
    procureQty: 4,
    qbOnHandAtOrder: 0,
    sellUnitPrice: 12.5,
  });
  expect(order?.procurementTasks).toMatchObject([
    { quantity: 4, status: "open", lineId: order?.lines[0]?._id },
  ]);

  const stock = await t.query(api.inventory.availabilityForSku, { sku: "GLV-NIT-300" });
  expect(stock).toMatchObject({ onHand: 420, reserved: 0, available: 420 });
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(0);

  const movements = await t.run(async (ctx) => {
    return await ctx.db.query("inventoryMovements").collect();
  });
  expect(movements.filter((row) => row.type === "reserve")).toHaveLength(0);
});

test("short qbOnHand splits ship and procure quantities", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  await setQbOnHand(t, "GLV-NIT-300", 2);

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-SHORT",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 5 }],
  });

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order?.status).toBe("reserved");
  expect(order?.lines[0]).toMatchObject({
    quantity: 5,
    shipQty: 2,
    procureQty: 3,
    qbOnHandAtOrder: 2,
    sellUnitPrice: 9.1,
  });
  expect(order?.procurementTasks).toMatchObject([{ quantity: 3, status: "open" }]);
  expect(order?.sellTotal).toBe(45.5);

  const afterReserve = await t.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterReserve).toMatchObject({ onHand: 420, reserved: 2 });
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(0);

  await t.mutation(api.fulfillment.ship, { orderId });
  const afterShip = await t.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterShip).toMatchObject({ onHand: 418, reserved: 0 });
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(0);
});

test("cancel restores qbOnHand and reserved and cancels the open task", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  await setQbOnHand(t, "GLV-NIT-300", 2);

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-CANCEL",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 5 }],
  });

  await t.mutation(api.fulfillment.cancel, { orderId });
  await t.mutation(api.fulfillment.cancel, { orderId });

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order?.status).toBe("cancelled");
  expect(order?.procurementTasks).toMatchObject([{ quantity: 3, status: "cancelled" }]);

  const stock = await t.query(api.inventory.availabilityForSku, { sku: "GLV-NIT-300" });
  expect(stock).toMatchObject({ onHand: 420, reserved: 0, available: 420 });
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(2);
});

test("ship called twice does not double-decrement", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-SHIP-TWICE",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });

  await t.mutation(api.fulfillment.ship, { orderId });
  await t.mutation(api.fulfillment.ship, { orderId });

  const stock = await t.query(api.inventory.availabilityForSku, { sku: "GLV-NIT-300" });
  expect(stock).toMatchObject({ onHand: 418, reserved: 0 });
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(418);

  const shipMovements = await t.run(async (ctx) => {
    const rows = await ctx.db.query("inventoryMovements").collect();
    return rows.filter((row) => row.type === "ship");
  });
  expect(shipMovements).toHaveLength(1);
  expect(shipMovements[0]?.quantity).toBe(2);
});

test("a later line on the same SKU sees the reduced QuickBooks quantity", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  await setQbOnHand(t, "GLV-NIT-300", 3);

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-SPLIT-SKU",
    ...shipTo,
    items: [
      { sku: "GLV-NIT-300", quantity: 2 },
      { sku: "GLV-NIT-300", quantity: 2 },
    ],
  });

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order?.lines).toMatchObject([
    { quantity: 2, shipQty: 2, procureQty: 0, qbOnHandAtOrder: 3 },
    { quantity: 2, shipQty: 1, procureQty: 1, qbOnHandAtOrder: 1 },
  ]);
  expect(order?.procurementTasks).toMatchObject([{ quantity: 1, status: "open" }]);
  expect(
    (await t.query(api.inventory.availabilityForSku, { sku: "GLV-NIT-300" }))?.reserved,
  ).toBe(3);
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(0);

  await t.mutation(api.fulfillment.ship, { orderId });
  const afterShip = await t.query(api.inventory.availabilityForSku, {
    sku: "GLV-NIT-300",
  });
  expect(afterShip).toMatchObject({ onHand: 417, reserved: 0 });
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(0);
});

test("legacy lines without shipQty ship and release the full quantity without touching qbOnHand", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  const shipOrderId = await t.run(async (ctx) => {
    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", "GLV-NIT-300"))
      .unique();
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "northside"))
      .unique();
    const location = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "MAIN"))
      .unique();
    if (!sku || !storefront || !location) throw new Error("Demo seed is incomplete.");
    const level = await ctx.db
      .query("inventoryLevels")
      .withIndex("by_sku_location", (q) =>
        q.eq("skuId", sku._id).eq("locationId", location._id),
      )
      .unique();
    if (!level) throw new Error("MAIN level is missing.");
    await ctx.db.patch(level._id, { reserved: 2 });
    const orderId = await ctx.db.insert("fulfillmentOrders", {
      storefrontId: storefront._id,
      externalOrderId: "LEGACY-SHIP",
      status: "reserved",
      shipToName: "Ada Lovelace",
      shipToAddress1: "1 Market St",
      shipToCity: "San Francisco",
      shipToState: "CA",
      shipToPostcode: "94105",
      shipToCountry: "US",
      wholesaleTotal: 18.2,
    });
    await ctx.db.insert("fulfillmentLines", {
      orderId,
      skuId: sku._id,
      quantity: 2,
      wholesaleUnitPrice: 9.1,
    });
    return orderId;
  });

  await t.mutation(api.fulfillment.ship, { orderId: shipOrderId });
  expect(
    await t.query(api.inventory.availabilityForSku, { sku: "GLV-NIT-300" }),
  ).toMatchObject({ onHand: 418, reserved: 0 });
  expect((await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" }))?.qbOnHand).toBe(420);

  const cancelOrderId = await t.run(async (ctx) => {
    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", "GAU-4X4-100"))
      .unique();
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", "northside"))
      .unique();
    const location = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "MAIN"))
      .unique();
    if (!sku || !storefront || !location) throw new Error("Demo seed is incomplete.");
    const level = await ctx.db
      .query("inventoryLevels")
      .withIndex("by_sku_location", (q) =>
        q.eq("skuId", sku._id).eq("locationId", location._id),
      )
      .unique();
    if (!level) throw new Error("MAIN level is missing.");
    await ctx.db.patch(level._id, { reserved: level.reserved + 3 });
    const orderId = await ctx.db.insert("fulfillmentOrders", {
      storefrontId: storefront._id,
      externalOrderId: "LEGACY-CANCEL",
      status: "reserved",
      shipToName: "Ada Lovelace",
      shipToAddress1: "1 Market St",
      shipToCity: "San Francisco",
      shipToState: "CA",
      shipToPostcode: "94105",
      shipToCountry: "US",
      wholesaleTotal: 10.2,
    });
    await ctx.db.insert("fulfillmentLines", {
      orderId,
      skuId: sku._id,
      quantity: 3,
      wholesaleUnitPrice: 3.4,
    });
    return orderId;
  });

  await t.mutation(api.fulfillment.cancel, { orderId: cancelOrderId });
  expect(
    await t.query(api.inventory.availabilityForSku, { sku: "GAU-4X4-100" }),
  ).toMatchObject({ onHand: 180, reserved: 0 });
  expect((await t.query(api.skus.getBySku, { sku: "GAU-4X4-100" }))?.qbOnHand).toBe(180);
});
