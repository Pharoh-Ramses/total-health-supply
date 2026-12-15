import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };
const STORE = "https://shop.example";
type Tester = TestConvex<typeof schema>;
type WooOrder = Record<string, unknown>;

let live: WooOrder[] = [];
let trash: WooOrder[] = [];
const requested: URL[] = [];

function address(first: string, last: string, email?: string) {
  return {
    first_name: first,
    last_name: last,
    company: "",
    address_1: "1 Main St",
    address_2: "",
    city: "Austin",
    state: "TX",
    postcode: "78701",
    country: "US",
    ...(email ? { email, phone: "555" } : {}),
  };
}

function line(productId: number, sku: string, quantity: number, price: number, variationId = 0) {
  return {
    product_id: productId,
    variation_id: variationId,
    sku,
    name: `Item ${sku}`,
    quantity,
    price,
    subtotal: (price * quantity).toFixed(2),
    total: (price * quantity).toFixed(2),
  };
}

function order(id: number, extra: Partial<WooOrder> & { lines: unknown[]; email: string; customer?: number }): WooOrder {
  const { lines, email, customer, ...rest } = extra;
  return {
    id,
    number: String(id),
    status: "completed",
    currency: "USD",
    date_created_gmt: "2026-10-01T15:00:00",
    date_modified_gmt: "2026-10-02T15:00:00",
    date_paid_gmt: "2026-10-01T15:01:00",
    date_completed_gmt: "2026-10-02T15:00:00",
    total: "0.00",
    discount_total: "0.00",
    shipping_total: "5.00",
    total_tax: "0.00",
    customer_id: customer ?? 0,
    customer_note: "",
    billing: address("Ada", "Lovelace", email),
    shipping: address("Ada", "Lovelace"),
    payment_method_title: "Credit card",
    refunds: [],
    line_items: lines,
    ...rest,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-09T12:00:00Z"));
  vi.stubEnv("WOO_STORE_URL", STORE);
  vi.stubEnv("WOO_CONSUMER_KEY", "ck_test");
  vi.stubEnv("WOO_CONSUMER_SECRET", "cs_test");
  live = [];
  trash = [];
  requested.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input));
    requested.push(url);
    const single = /\/orders\/(\d+)$/.exec(url.pathname);
    if (single) {
      const found = [...live, ...trash].find((candidate) => candidate.id === Number(single[1]));
      return new Response(JSON.stringify(found ?? {}), { status: found ? 200 : 404 });
    }
    const page = Number(url.searchParams.get("page") ?? "1");
    const rows = url.searchParams.get("status") === "trash" ? trash : live;
    return new Response(JSON.stringify(rows.slice((page - 1) * 100, page * 100)), {
      headers: { "content-type": "application/json", "x-wp-totalpages": String(Math.max(1, Math.ceil(rows.length / 100))) },
    });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function seeded(): Promise<Tester> {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  await t.run(async (ctx) => {
    const gloves = await ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", "GLV-NIT-300")).unique();
    await ctx.db.patch(gloves!._id, { wooCommerceId: 501 });
  });
  return t;
}

async function skuId(t: Tester, code: string): Promise<Id<"skus">> {
  const found = await t.run(async (ctx) => ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", code)).unique());
  return found!._id;
}

async function sync(t: Tester, mode: "full" | "changes") {
  await t.mutation(internal.syncs.requestWooOrders, { actor, mode });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return (await t.query(api.syncs.status, {})).wooOrders;
}

async function untouched(t: Tester) {
  return await t.run(async (ctx) => ({
    inventoryLevels: await ctx.db.query("inventoryLevels").collect(),
    inventoryMovements: await ctx.db.query("inventoryMovements").collect(),
    fulfillmentOrders: await ctx.db.query("fulfillmentOrders").collect(),
    fulfillmentLines: await ctx.db.query("fulfillmentLines").collect(),
    procurementTasks: await ctx.db.query("procurementTasks").collect(),
    shipstationJobs: await ctx.db.query("shipstationJobs").collect(),
    qboStockJobs: await ctx.db.query("qboStockJobs").collect(),
    queueCounts: await ctx.db.query("queueCounts").collect(),
  }));
}

async function imported(t: Tester) {
  return await t.run(async (ctx) => ({
    orders: await ctx.db.query("storefrontOrders").collect(),
    lines: await ctx.db.query("storefrontOrderLines").collect(),
    customers: await ctx.db.query("storefrontCustomers").collect(),
  }));
}

function history() {
  live = [
    order(1001, {
      customer: 77,
      email: "Ada@Example.com",
      total: "35.00",
      lines: [{ ...line(500, "GLV-NIT-300", 3, 10, 501), price: 10.000000000000002 }, line(900, "GONE-1", 1, 0)],
    }),
    order(1002, {
      email: "guest@example.com",
      status: "processing",
      date_created_gmt: "2026-10-03T15:00:00",
      total: "12.00",
      billing: address("Grace", "Hopper", "guest@example.com"),
      lines: [line(0, "GAU-4X4-100", 2, 6)],
    }),
    order(1003, {
      email: "guest@example.com",
      status: "failed",
      date_created_gmt: "2026-10-05T15:00:00",
      total: "60.00",
      billing: address("Grace", "Hopper", "guest@example.com"),
      lines: [line(0, "GAU-4X4-100", 10, 6)],
    }),
  ];
}

test("a full sync imports orders, customers, and lines and leaves stock, fulfillment, and queues alone", async () => {
  const t = await seeded();
  history();
  const before = await untouched(t);

  const status = await sync(t, "full");
  expect(status.last).toMatchObject({ outcome: "ok", mode: "full", processed: 3, created: 3, updated: 0 });
  expect(await untouched(t)).toEqual(before);

  const { orders, lines, customers } = await imported(t);
  expect(orders).toHaveLength(3);
  const first = orders.find((row) => row.wooCommerceId === 1001)!;
  expect(first).toMatchObject({
    source: "woocommerce",
    orderNumber: "1001",
    status: "completed",
    email: "ada@example.com",
    total: 35,
    queue: "accepted",
    createdAt: Date.parse("2026-10-01T15:00:00Z"),
    paymentMethodTitle: "Credit card",
    woo: { shippingTotal: 5, paidAt: Date.parse("2026-10-01T15:01:00Z"), customerWooId: 77 },
  });
  expect(first.fulfillmentOrderId).toBeUndefined();

  const gloves = await skuId(t, "GLV-NIT-300");
  const gauze = await skuId(t, "GAU-4X4-100");
  const firstLines = lines.filter((row) => row.orderId === first._id).sort((a, b) => a.position - b.position);
  expect(firstLines).toMatchObject([
    { skuId: gloves, sku: "GLV-NIT-300", quantity: 3, unitPrice: 10, lineTotal: 30, status: "completed", orderedAt: first.createdAt },
    { sku: "GONE-1", quantity: 1 },
  ]);
  expect(firstLines[1].skuId).toBeUndefined();
  expect(lines.filter((row) => row.skuId === gauze)).toHaveLength(2);

  expect(customers.find((row) => row.wooCommerceId === 77)).toMatchObject({ email: "ada@example.com", ordersCount: 1, totalSpent: 35 });
  expect(customers.find((row) => row.email === "guest@example.com")).toMatchObject({ firstName: "Grace", ordersCount: 1, totalSpent: 12 });
});

test("rerunning the full sync changes nothing", async () => {
  const t = await seeded();
  history();
  await sync(t, "full");
  const first = await imported(t);

  const status = await sync(t, "full");
  expect(status.last).toMatchObject({ outcome: "ok", processed: 3, created: 0, updated: 0 });
  expect(await imported(t)).toEqual(first);
});

test("a changes run moves an order to its new status, its lines with it, and asks only for recent changes", async () => {
  const t = await seeded();
  history();
  await sync(t, "full");
  vi.setSystemTime(new Date("2026-11-09T13:00:00Z"));
  requested.length = 0;
  live = [{ ...live[1], status: "refunded", refunds: [{ id: 1, total: "-12.00" }] }];

  const status = await sync(t, "changes");
  expect(status.last).toMatchObject({ outcome: "ok", mode: "changes", updated: 1 });
  expect(requested.filter((url) => url.pathname.endsWith("/orders")).map((url) => url.searchParams.get("modified_after"))).toEqual([
    "2026-11-09T11:50:00",
    "2026-11-09T11:50:00",
  ]);
  const { orders, lines, customers } = await imported(t);
  const refunded = orders.find((row) => row.wooCommerceId === 1002)!;
  expect(refunded).toMatchObject({ status: "refunded", woo: { refundTotal: 12 } });
  expect(lines.filter((row) => row.orderId === refunded._id).map((row) => row.status)).toEqual(["refunded"]);
  expect(customers.find((row) => row.email === "guest@example.com")).toMatchObject({ ordersCount: 0, totalSpent: 0 });
});

test("an order already imported by Woo id is adopted instead of duplicated", async () => {
  const t = await seeded();
  history();
  await t.run(async (ctx) => {
    const storefront = await ctx.db.query("storefronts").withIndex("by_slug", (q) => q.eq("slug", "ths")).unique();
    const customerId = await ctx.db.insert("storefrontCustomers", {
      storefrontId: storefront!._id,
      email: "ada@example.com",
      ordersCount: 9,
      totalSpent: 999,
      wooCommerceId: 77,
    });
    const blank = { firstName: "", lastName: "", address1: "", city: "", state: "", postcode: "", country: "" };
    await ctx.db.insert("storefrontOrders", {
      storefrontId: storefront!._id,
      customerId,
      orderNumber: "1001",
      status: "processing",
      email: "ada@example.com",
      total: 35,
      currency: "USD",
      billing: blank,
      shipping: blank,
      lineItems: [],
      createdAt: 1,
      source: "woocommerce",
      wooCommerceId: 1001,
    });
  });

  await sync(t, "full");
  const { orders, customers } = await imported(t);
  expect(orders.filter((row) => row.wooCommerceId === 1001)).toMatchObject([{ status: "completed", queue: "accepted", lineItems: [{}, {}] }]);
  expect(customers.filter((row) => row.wooCommerceId === 77)).toMatchObject([{ ordersCount: 1, totalSpent: 35, firstName: "Ada" }]);
});

test("a staff retry cannot send an imported order to fulfillment", async () => {
  const t = await seeded();
  history();
  await sync(t, "full");
  const { orders } = await imported(t);
  await expect(
    t.mutation(internal.fulfillment.retryHeldCheckout, { actor, storefrontOrderId: orders[0]._id }),
  ).rejects.toThrow(/fulfilled outside/);
  expect((await untouched(t)).fulfillmentOrders).toEqual([]);
});

test("the sales summary counts only sale statuses and buckets them by UTC month", async () => {
  const t = await seeded();
  live = [
    order(1, { email: "a@example.com", date_created_gmt: "2026-11-05T10:00:00", lines: [line(0, "GAU-4X4-100", 2, 5)] }),
    order(2, { email: "a@example.com", status: "processing", date_created_gmt: "2026-09-30T23:59:59", lines: [line(0, "GAU-4X4-100", 3, 5), line(0, "GAU-4X4-100", 1, 5)] }),
    order(3, { email: "a@example.com", status: "on-hold", date_created_gmt: "2025-01-15T00:00:00", lines: [line(0, "GAU-4X4-100", 4, 5)] }),
    order(4, { email: "a@example.com", status: "failed", date_created_gmt: "2026-11-01T00:00:00", lines: [line(0, "GAU-4X4-100", 50, 5)] }),
    order(5, { email: "a@example.com", status: "cancelled", date_created_gmt: "2026-10-01T00:00:00", lines: [line(0, "GAU-4X4-100", 50, 5)] }),
    order(6, { email: "a@example.com", status: "mystery", date_created_gmt: "2026-10-01T00:00:00", lines: [line(0, "GAU-4X4-100", 50, 5)] }),
    order(7, { email: "a@example.com", date_created_gmt: "2020-01-01T00:00:00", lines: [line(0, "GAU-4X4-100", 7, 5)] }),
  ];
  await sync(t, "full");

  const summary = await t.query(api.skuHistory.sales, { skuId: await skuId(t, "GAU-4X4-100") });
  expect(summary.lifetime).toEqual({
    units: 17,
    revenue: 85,
    orders: 4,
    firstSoldAt: Date.parse("2020-01-01T00:00:00Z"),
    lastSoldAt: Date.parse("2026-11-05T10:00:00Z"),
  });
  expect(summary.recent).toEqual({ days30: 2, days90: 6, days365: 6 });
  expect(summary.monthly).toHaveLength(24);
  expect(summary.monthly[0].month).toBe("2024-12");
  expect(summary.monthly.at(-1)).toEqual({ month: "2026-11", units: 2, revenue: 10, orders: 1 });
  expect(summary.monthly.find((bucket) => bucket.month === "2026-10")).toEqual({ month: "2026-10", units: 0, revenue: 0, orders: 0 });
  expect(summary.monthly.find((bucket) => bucket.month === "2026-09")).toEqual({ month: "2026-09", units: 4, revenue: 20, orders: 1 });
  expect(summary.monthly.find((bucket) => bucket.month === "2025-01")).toEqual({ month: "2025-01", units: 4, revenue: 20, orders: 1 });
  expect(summary.monthly.reduce((sum, bucket) => sum + bucket.units, 0)).toBe(10);
});

test("the order pages filter by status, search by email, and list a SKU's orders newest first", async () => {
  const t = await seeded();
  history();
  await sync(t, "full");
  const paginationOpts = { numItems: 10, cursor: null };

  const all = await t.query(api.wooOrders.page, { paginationOpts });
  expect(all.page.map((row) => row.number)).toEqual(["1003", "1002", "1001"]);
  expect(all.page.find((row) => row.number === "1001")).toMatchObject({
    customerName: "Ada Lovelace",
    email: "ada@example.com",
    lineCount: 2,
    units: 4,
    total: 35,
    status: { value: "completed", label: "Completed", tone: "positive", sale: true },
  });
  const failed = await t.query(api.wooOrders.page, { status: "failed", paginationOpts });
  expect(failed.page.map((row) => row.number)).toEqual(["1003"]);
  const searched = await t.query(api.wooOrders.page, { search: "Hopper", paginationOpts });
  expect(searched.page.map((row) => row.number).sort()).toEqual(["1002", "1003"]);

  expect(await t.query(api.wooOrders.statusCounts, {})).toMatchObject({
    total: 3,
    statuses: [
      { value: "completed", count: 1 },
      { value: "processing", count: 1 },
      { value: "failed", count: 1, tone: "caution", sale: false },
    ],
  });

  const gauze = await skuId(t, "GAU-4X4-100");
  const skuOrders = await t.query(api.skuHistory.ordersPage, { skuId: gauze, paginationOpts });
  expect(skuOrders.page).toMatchObject([
    { orderNumber: "1003", status: { value: "failed" }, quantity: 10 },
    { orderNumber: "1002", source: "woocommerce", customerName: "Grace Hopper", quantity: 2, unitPrice: 6, lineTotal: 12 },
  ]);
});

test("the order detail joins lines to products and links to the WooCommerce admin", async () => {
  const t = await seeded();
  history();
  await sync(t, "full");
  const first = (await imported(t)).orders.find((row) => row.wooCommerceId === 1001)!;

  const detail = await t.query(api.wooOrders.detail, { orderId: first._id });
  expect(detail).toMatchObject({
    source: "woocommerce",
    number: "1001",
    adminUrl: `${STORE}/wp-admin/post.php?post=1001&action=edit`,
    customer: { name: "Ada Lovelace", ordersCount: 1, wooCommerceId: 77 },
    totals: { lines: 30, shipping: 5, total: 35 },
    payment: { methodTitle: "Credit card" },
    lines: [
      { skuId: await skuId(t, "GLV-NIT-300"), productSlug: "nitrile-exam-gloves-300", quantity: 3 },
      { skuId: null, sku: "GONE-1", productSlug: null },
    ],
  });
});

async function deliver(t: Tester, topic: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("whsec"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const response = await t.fetch("/woo/webhook", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", "x-wc-webhook-topic": topic, "x-wc-webhook-signature": btoa(String.fromCharCode(...mac)) },
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return response;
}

test("an order webhook upserts that one order, and a deleted order becomes trash with its rows kept", async () => {
  const t = await seeded();
  vi.stubEnv("WOO_WEBHOOK_SECRET", "whsec");
  history();

  expect((await deliver(t, "order.created", JSON.stringify({ id: 1002 }))).status).toBe(200);
  expect(requested.map((url) => url.pathname)).toEqual(["/wp-json/wc/v3/orders/1002"]);
  let rows = await imported(t);
  expect(rows.orders).toMatchObject([{ wooCommerceId: 1002, status: "processing" }]);
  expect(rows.lines).toHaveLength(1);
  expect((await t.query(api.syncs.status, {})).wooOrders.lastEventAt).toBe(Date.now());

  await deliver(t, "order.deleted", JSON.stringify({ id: 1002 }));
  rows = await imported(t);
  expect(rows.orders).toMatchObject([{ wooCommerceId: 1002, status: "trash" }]);
  expect(rows.lines).toMatchObject([{ status: "trash" }]);
});

const checkoutAddress = {
  firstName: "Ada",
  lastName: "Lovelace",
  address1: "1 Main St",
  city: "Austin",
  state: "TX",
  postcode: "78701",
  country: "US",
};

test("Square checkout writes its lines, and the backfill fills in older Square orders once", async () => {
  const t = await seeded();
  await t.mutation(internal.fulfillment.acceptCheckout, {
    clerkUserId: "buyer_1",
    email: "ada@example.com",
    squarePaymentId: "pay_1",
    paymentStatus: "COMPLETED",
    total: 20,
    environment: "sandbox",
    billing: checkoutAddress,
    shipping: checkoutAddress,
    lineItems: [
      { sku: "GLV-NIT-300", title: "Gloves", slug: "gloves", quantity: 2, unitPrice: 10, lineTotal: 20, purchaseType: "one_time" },
    ],
  });
  const gloves = await skuId(t, "GLV-NIT-300");
  expect((await imported(t)).lines).toMatchObject([{ skuId: gloves, quantity: 2, lineTotal: 20, status: "processing" }]);
  expect((await t.query(api.skuHistory.ordersPage, { skuId: gloves, paginationOpts: { numItems: 5, cursor: null } })).page).toMatchObject([
    { source: "square", quantity: 2 },
  ]);

  await t.run(async (ctx) => {
    for (const row of await ctx.db.query("storefrontOrderLines").collect()) await ctx.db.delete(row._id);
  });
  expect(await t.mutation(internal.migrations.backfillOrderLines, { dryRun: false })).toMatchObject({ orders: 1, written: 1, isDone: true });
  expect(await t.mutation(internal.migrations.backfillOrderLines, { dryRun: false })).toMatchObject({ orders: 1, written: 0 });
  expect((await imported(t)).lines).toMatchObject([{ skuId: gloves, quantity: 2 }]);
});

test("the stock timeline walks back from current on-hand and stops at an unsigned movement", async () => {
  const t = await seeded();
  const gauze = await skuId(t, "GAU-4X4-100");
  await t.mutation(internal.inventory.setCount, { actor, skuId: gauze, expectedMovementId: (await t.query(api.inventory.stockForSku, { skuId: gauze }))!.lastPhysicalMovementId, onHand: 150, reason: "Cycle count" });

  const timeline = await t.query(api.skuHistory.stockTimeline, { skuId: gauze });
  expect(timeline.onHand).toBe(150);
  expect(timeline.end).toBe("start_of_history");
  expect(timeline.points.map((point) => [point.delta, point.onHandBefore, point.onHandAfter])).toEqual([
    [-30, 180, 150],
    [180, 0, 180],
  ]);

  const lido = await skuId(t, "LIDO-2-50");
  await t.run(async (ctx) => {
    const main = await ctx.db.query("locations").withIndex("by_code", (q) => q.eq("code", "MAIN")).unique();
    await ctx.db.insert("inventoryMovements", { skuId: lido, locationId: main!._id, type: "adjust", quantity: 5 });
  });
  await t.mutation(internal.inventory.setCount, { actor, skuId: lido, expectedMovementId: (await t.query(api.inventory.stockForSku, { skuId: lido }))!.lastPhysicalMovementId, onHand: 20, reason: "Cycle count" });
  const legacy = await t.query(api.skuHistory.stockTimeline, { skuId: lido });
  expect(legacy.end).toBe("unsigned_movement");
  expect(legacy.points.map((point) => [point.delta, point.onHandBefore, point.onHandAfter])).toEqual([[-4, 24, 20]]);
});
