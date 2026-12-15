import { convexTest, type TestConvex } from "convex-test";
import { expect, test } from "vitest";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };
type Tester = TestConvex<typeof schema>;
type View = "in_stock" | "reserved" | "low" | "out";

const GLOVES = "GLV-NIT-300";
const GAUZE = "GAU-4X4-100";
const LIDO = "LIDO-2-50";

async function seeded(): Promise<Tester> {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  return t;
}

async function skuIdOf(t: Tester, sku: string): Promise<Id<"skus">> {
  const row = await t.run((ctx) =>
    ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", sku))
      .unique(),
  );
  if (!row) throw new Error(`no sku ${sku}`);
  return row._id;
}

async function count(t: Tester, sku: string, onHand: number) {
  const skuId = await skuIdOf(t, sku);
  const stock = await t.query(api.inventory.stockForSku, { skuId });
  await t.mutation(internal.inventory.setCount, {
    actor,
    skuId,
    expectedMovementId: stock!.lastPhysicalMovementId,
    onHand,
    reason: "shelf count",
  });
}

async function newProduct(t: Tester, sku: string, title: string) {
  const { skuId } = await t.mutation(internal.skus.createProduct, {
    actor,
    sku,
    title,
    distributionClass: "otc",
  });
  return skuId;
}

async function view(t: Tester, which: View) {
  const page = await t.query(api.inventory.stockPage, {
    view: which,
    paginationOpts: { numItems: 100, cursor: null },
  });
  return page.page.map((row) => [row.sku, row.onHand, row.reserved]);
}

async function search(t: Tester, which: View, text: string) {
  const found = await t.query(api.inventory.stockSearch, {
    view: which,
    search: text,
  });
  return found.rows.map((row) => row.sku);
}

test("in stock lists products with units on hand, most first, and out of stock lists stock records at zero", async () => {
  const t = await seeded();
  const never = await newProduct(t, "NEW-1", "Never stocked swabs");
  await count(t, LIDO, 0);
  await t.run(async (ctx) => {
    const qbo = await ctx.db
      .query("locations")
      .withIndex("by_code", (q) => q.eq("code", "QBO"))
      .unique();
    await ctx.db.insert("inventoryLevels", {
      skuId: never,
      locationId: qbo!._id,
      onHand: 99,
      reserved: 0,
    });
  });

  expect(await view(t, "in_stock")).toEqual([
    [GLOVES, 420, 0],
    [GAUZE, 180, 0],
  ]);
  expect(await view(t, "out")).toEqual([[LIDO, 0, 0]]);
});

test("a receipt moves a product into in stock and a zero count moves it out", async () => {
  const t = await seeded();
  await newProduct(t, "NEW-1", "Alcohol prep pads");
  expect(await view(t, "in_stock")).not.toContainEqual(["NEW-1", 5, 0]);

  await t.mutation(internal.inventory.postReceipt, {
    actor,
    reference: "PO-77",
    lines: [{ sku: "NEW-1", quantity: 5 }],
  });
  expect(await view(t, "in_stock")).toEqual([
    [GLOVES, 420, 0],
    [GAUZE, 180, 0],
    [LIDO, 24, 0],
    ["NEW-1", 5, 0],
  ]);
  expect(await view(t, "out")).toEqual([]);

  await count(t, "NEW-1", 0);
  expect((await view(t, "in_stock")).map(([sku]) => sku)).toEqual([
    GLOVES,
    GAUZE,
    LIDO,
  ]);
  expect(await view(t, "out")).toEqual([["NEW-1", 0, 0]]);
});

test("the in stock view pages in on-hand order", async () => {
  const t = await seeded();
  const first = await t.query(api.inventory.stockPage, {
    view: "in_stock",
    paginationOpts: { numItems: 2, cursor: null },
  });
  expect(first.page.map((row) => row.sku)).toEqual([GLOVES, GAUZE]);
  const second = await t.query(api.inventory.stockPage, {
    view: "in_stock",
    paginationOpts: { numItems: 2, cursor: first.continueCursor },
  });
  expect(second.page.map((row) => row.sku)).toEqual([LIDO]);
  expect(second.isDone).toBe(true);
});

test("reserved lists products with units claimed by orders", async () => {
  const t = await seeded();
  expect(await view(t, "reserved")).toEqual([]);
  await t.mutation(internal.fulfillment.createManual, {
    actor,
    storefrontSlug: "northside",
    externalOrderId: "NS-1",
    shipToName: "Ada Lovelace",
    shipToAddress1: "1 Market St",
    shipToCity: "San Francisco",
    shipToState: "CA",
    shipToPostcode: "94105",
    items: [{ sku: GLOVES, quantity: 30 }],
  });
  expect(await view(t, "reserved")).toEqual([[GLOVES, 420, 30]]);
  expect((await t.query(api.inventory.stockSummary, {})).reserved).toEqual({
    products: 1,
    units: 30,
    complete: true,
  });
});

test("low lists products at or under their threshold", async () => {
  const t = await seeded();
  await t.mutation(internal.skus.editProduct, {
    actor,
    skuId: await skuIdOf(t, GAUZE),
    changes: { lowStockThreshold: 200 },
  });
  expect(await view(t, "low")).toEqual([[GAUZE, 180, 0]]);
  expect((await t.query(api.inventory.stockSummary, {})).low.products).toBe(1);
});

test("the summary counts products and units in each view", async () => {
  const t = await seeded();
  await count(t, LIDO, 0);
  await newProduct(t, "NEW-1", "Never stocked swabs");
  expect(await t.query(api.inventory.stockSummary, {})).toEqual({
    inStock: { products: 2, units: 600, complete: true },
    reserved: { products: 0, units: 0, complete: true },
    low: { products: 0, units: 0, complete: true },
    out: { products: 1, units: 0, complete: true },
  });
});

test("search finds products whose name or SKU holds every word, within the view", async () => {
  const t = await seeded();
  await count(t, LIDO, 0);
  expect(await search(t, "in_stock", "nitrile")).toEqual([GLOVES]);
  expect(await search(t, "in_stock", "SPONGES 4x4")).toEqual([GAUZE]);
  expect(await search(t, "in_stock", "gau-4x")).toEqual([GAUZE]);
  expect(await search(t, "in_stock", "lidocaine")).toEqual([]);
  expect(await search(t, "out", "lidocaine")).toEqual([LIDO]);
  expect(await search(t, "in_stock", "  ")).toEqual([GLOVES, GAUZE]);
});
