import { convexTest, type TestConvex } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { MEMBERSHIP_DECLINED_RX_REASON } from "./lib/licenses";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
type Tester = TestConvex<typeof schema>;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function seeded(base: Tester = convexTest(schema, modules)): Promise<Tester> {
  const t = base.withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  return t;
}

type Sale = {
  company?: string;
  email: string;
  customer?: number;
  status?: string;
  day?: number;
  lines: Array<[sku: string, quantity: number, unitPrice: number]>;
};

function wooOrder(id: number, sale: Sale) {
  const createdAt = Date.UTC(2026, 9, sale.day ?? 1);
  const address = {
    firstName: sale.email.split("@")[0],
    lastName: "Buyer",
    ...(sale.company ? { company: sale.company } : {}),
    address1: "1 Main St",
    city: "Austin",
    state: "TX",
    postcode: "78701",
    country: "US",
  };
  const lines = sale.lines.map(([sku, quantity, unitPrice]) => ({
    productId: 0,
    variationId: 0,
    sku,
    title: `Item ${sku}`,
    quantity,
    unitPrice,
    lineTotal: quantity * unitPrice,
  }));
  return {
    wooCommerceId: id,
    number: String(id),
    status: sale.status ?? "completed",
    currency: "USD",
    createdAt,
    modifiedAt: createdAt,
    paidAt: createdAt,
    completedAt: null,
    total: lines.reduce((sum, line) => sum + line.lineTotal, 0),
    discountTotal: 0,
    shippingTotal: 0,
    taxTotal: 0,
    refundTotal: 0,
    customerWooId: sale.customer ?? 0,
    email: sale.email,
    billing: { ...address, email: sale.email, phone: "555-0100" },
    shipping: address,
    paymentMethodTitle: null,
    customerNote: null,
    lines,
  };
}

async function sync(t: Tester, orders: Array<[id: number, sale: Sale]>) {
  await t.mutation(internal.wooOrders.applyEvent, { orders: orders.map(([id, sale]) => wooOrder(id, sale)), trashed: [] });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

async function clientNamed(t: Tester, name: string) {
  const row = (await t.query(api.clients.directory, {})).find((client) => client.name === name);
  return row ? await t.query(api.clients.detail, { clientId: row._id }) : null;
}

async function skuId(t: Tester, code: string): Promise<Id<"skus">> {
  return await t.run(async (ctx) => (await ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", code)).unique())!._id);
}

const prices = (detail: Awaited<ReturnType<typeof clientNamed>>) =>
  detail!.prices.map((price) => ({ sku: price.sku, unitPrice: price.unitPrice, kind: price.terms.kind }));

test("orders group by billing company, and a staff login ordering for two companies is a user of neither", async () => {
  const t = await seeded();
  await sync(t, [
    [1, { company: "Acme Clinic, LLC", email: "jeremy.janke@totalhealth.supply", customer: 5, lines: [["GLV-NIT-300", 2, 10]] }],
    [2, { company: "Bright Health", email: "jeremy.janke@totalhealth.supply", customer: 5, day: 2, lines: [["GAU-4X4-100", 1, 5]] }],
    [3, { company: "ACME Clinic", email: "ada@acme.example", customer: 6, day: 3, lines: [["GLV-NIT-300", 1, 10]] }],
    [4, { email: "solo@example.com", day: 4, lines: [["GLV-NIT-300", 1, 10]] }],
  ]);

  const acme = await clientNamed(t, "Acme Clinic, LLC");
  expect(acme).toMatchObject({
    membership: { status: "approved", basis: "order_history" },
    companyNames: ["ACME Clinic", "Acme Clinic, LLC"],
    orderStats: { orderCount: 2, totalSpent: 30 },
    users: [{ email: "ada@acme.example" }],
  });
  expect(acme!.orders.map((order) => order.number)).toEqual(["3", "1"]);
  expect(acme!.contacts.map((contact) => contact.email)).toEqual(["ada@acme.example", null]);
  expect(acme!.company?.email).toBe("ada@acme.example");

  const bright = (await clientNamed(t, "Bright Health"))!;
  expect(bright).toMatchObject({ users: [], orderStats: { orderCount: 1 }, company: { phone: "555-0100" } });
  expect(bright.company?.email).toBeUndefined();
  expect(bright.contacts).toEqual([expect.objectContaining({ name: "jeremy.janke Buyer", email: null, phone: "555-0100" })]);

  const members = (await t.query(api.clients.directory, {})).filter((client) => client.membership !== null);
  expect(members.map((client) => client.name).sort()).toEqual(["Acme Clinic, LLC", "Bright Health"]);
  const customers = await t.run((ctx) => ctx.db.query("storefrontCustomers").collect());
  expect(customers.find((row) => row.email === "jeremy.janke@totalhealth.supply")?.clientId).toBeUndefined();
});

test("a zero-price line and an at-retail line create no negotiated price, and a later price at retail removes one", async () => {
  const t = await seeded();
  await sync(t, [
    [1, { company: "Acme", email: "ada@acme.example", lines: [["GLV-NIT-300", 1, 0], ["GAU-4X4-100", 2, 6.5], ["LIDO-2-50", 1, 20]] }],
  ]);
  expect(prices(await clientNamed(t, "Acme"))).toEqual([{ sku: "LIDO-2-50", unitPrice: 20, kind: "order_history" }]);
  expect((await clientNamed(t, "Acme"))!.prices[0]).toMatchObject({ retailPrice: 29, orderNumber: "1", terms: { retailPrice: 29 } });

  await sync(t, [[2, { company: "Acme", email: "ada@acme.example", day: 2, lines: [["LIDO-2-50", 1, 0]] }]]);
  expect(prices(await clientNamed(t, "Acme"))).toEqual([{ sku: "LIDO-2-50", unitPrice: 20, kind: "order_history" }]);

  await sync(t, [[3, { company: "Acme", email: "ada@acme.example", day: 3, lines: [["LIDO-2-50", 1, 29]] }]]);
  expect(prices(await clientNamed(t, "Acme"))).toEqual([]);
});

const actor = { userId: "user_staff", orgId: "org_admin" };

async function setPrice(
  t: Tester,
  clientId: Id<"clients">,
  sku: string,
  price: { kind: "staff"; unitPrice: number } | { kind: "retail" } | { kind: "order_history" },
) {
  return await t.mutation(internal.clients.setPrice, { actor, clientId, skuId: await skuId(t, sku), price });
}

async function priceRows(t: Tester) {
  return await t.run((ctx) => ctx.db.query("clientPrices").collect());
}

test("a staff price survives refresh and order history never shadows it", async () => {
  const t = await seeded();
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  await setPrice(t, acme._id, "LIDO-2-50", { kind: "staff", unitPrice: 15 });
  await setPrice(t, acme._id, "GLV-NIT-300", { kind: "staff", unitPrice: 9 });

  await sync(t, [[2, { company: "Acme", email: "ada@acme.example", day: 2, lines: [["LIDO-2-50", 1, 18], ["GAU-4X4-100", 1, 5]] }]]);
  await t.mutation(internal.clients.refresh, { clientId: acme._id });

  expect(prices(await clientNamed(t, "Acme"))).toEqual([
    { sku: "GAU-4X4-100", unitPrice: 5, kind: "order_history" },
    { sku: "LIDO-2-50", unitPrice: 15, kind: "staff" },
    { sku: "GLV-NIT-300", unitPrice: 9, kind: "staff" },
  ]);
});

test("a SKU sent back to retail stays at retail through later orders and refreshes", async () => {
  const t = await seeded();
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  await setPrice(t, acme._id, "LIDO-2-50", { kind: "retail" });

  await sync(t, [[2, { company: "Acme", email: "ada@acme.example", day: 2, lines: [["LIDO-2-50", 1, 18]] }]]);
  await t.mutation(internal.clients.refresh, { clientId: acme._id });

  const detail = (await clientNamed(t, "Acme"))!;
  expect(prices(detail)).toEqual([{ sku: "LIDO-2-50", unitPrice: null, kind: "retail" }]);
  expect(detail.prices[0]).toMatchObject({ retailPrice: 29, percentBelowRetail: null });
  expect((await t.query(api.clients.directory, {})).find((row) => row.name === "Acme")?.negotiatedPrices).toBe(0);
});

test("restoring the inferred price drops the staff decision and re-derives the price at once", async () => {
  const t = await seeded();
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20], ["GAU-4X4-100", 1, 5]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  await setPrice(t, acme._id, "LIDO-2-50", { kind: "staff", unitPrice: 15 });
  await setPrice(t, acme._id, "GAU-4X4-100", { kind: "retail" });
  await setPrice(t, acme._id, "GLV-NIT-300", { kind: "staff", unitPrice: 9 });

  for (const sku of ["LIDO-2-50", "GAU-4X4-100", "GLV-NIT-300"]) await setPrice(t, acme._id, sku, { kind: "order_history" });

  expect(prices(await clientNamed(t, "Acme"))).toEqual([
    { sku: "GAU-4X4-100", unitPrice: 5, kind: "order_history" },
    { sku: "LIDO-2-50", unitPrice: 20, kind: "order_history" },
  ]);
  const restored = await priceRows(t);
  await setPrice(t, acme._id, "LIDO-2-50", { kind: "order_history" });
  expect(await priceRows(t)).toEqual(restored);
});

test("setting the same price twice writes nothing the second time", async () => {
  const t = await seeded();
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  for (const price of [{ kind: "staff", unitPrice: 14.999 }, { kind: "retail" }] as const) {
    vi.setSystemTime(Date.UTC(2026, 10, 1));
    await setPrice(t, acme._id, "LIDO-2-50", price);
    const once = await priceRows(t);
    vi.setSystemTime(Date.UTC(2026, 10, 2));
    await setPrice(t, acme._id, "LIDO-2-50", price.kind === "staff" ? { kind: "staff", unitPrice: 15 } : price);
    expect(await priceRows(t)).toEqual(once);
    expect(once).toHaveLength(1);
    expect(once[0].basis.setAt).toBe(Date.UTC(2026, 10, 1));
  }
  expect(prices(await clientNamed(t, "Acme"))).toEqual([{ sku: "LIDO-2-50", unitPrice: null, kind: "retail" }]);
});

test("a price needs a member client, a known product, and a finite amount of zero or more", async () => {
  const t = await seeded();
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  const outsider = await t.run((ctx) =>
    ctx.db.insert("clients", { slug: "outsider", name: "Outsider", status: "active", listsOtc: true, listsProviderOnly: false, hideSupplierIdentity: false }),
  );
  const before = await priceRows(t);
  for (const unitPrice of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    await expect(setPrice(t, acme._id, "LIDO-2-50", { kind: "staff", unitPrice })).rejects.toThrow(/zero or more/);
  }
  await expect(setPrice(t, outsider, "LIDO-2-50", { kind: "retail" })).rejects.toThrow(/no membership/);
  const gone = await t.run(async (ctx) => {
    const id = await ctx.db.insert("skus", { sku: "GONE-1", title: "Gone", slug: "gone-1", distributionClass: "otc", status: "active" });
    await ctx.db.delete(id);
    return id;
  });
  await expect(
    t.mutation(internal.clients.setPrice, { actor, clientId: acme._id, skuId: gone, price: { kind: "retail" } }),
  ).rejects.toThrow(/Product not found/);
  expect(await priceRows(t)).toEqual(before);

  await setPrice(t, acme._id, "LIDO-2-50", { kind: "staff", unitPrice: 0 });
  expect(prices(await clientNamed(t, "Acme"))).toEqual([{ sku: "LIDO-2-50", unitPrice: 0, kind: "staff" }]);
});

test("each price shows its cost, profit, margin, and the price order history would set", async () => {
  const t = await seeded();
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20], ["GAU-4X4-100", 1, 5]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  const setCost = async (sku: string, cost: number | null) =>
    await t.mutation(internal.skus.setCost, { actor, skuId: await skuId(t, sku), cost });
  const row = async (sku: string) => (await clientNamed(t, "Acme"))!.prices.find((price) => price.sku === sku);
  const inferredLido = { unitPrice: 20, orderNumber: "1", orderedAt: Date.UTC(2026, 9, 1) };

  await setCost("LIDO-2-50", 12);
  expect(await row("LIDO-2-50")).toMatchObject({ unitPrice: 20, cost: 12, profit: 8, marginPercent: 40, inferred: inferredLido });
  expect(await row("GAU-4X4-100")).toMatchObject({ unitPrice: 5, cost: null, profit: null, marginPercent: null, inferred: { unitPrice: 5 } });

  await setPrice(t, acme._id, "LIDO-2-50", { kind: "staff", unitPrice: 18 });
  expect(await row("LIDO-2-50")).toMatchObject({ terms: { kind: "staff", unitPrice: 18 }, profit: 6, marginPercent: 33.3, inferred: inferredLido });

  await setPrice(t, acme._id, "GLV-NIT-300", { kind: "retail" });
  await setCost("GLV-NIT-300", 10.85);
  expect(await row("GLV-NIT-300")).toMatchObject({ unitPrice: null, retailPrice: 12.85, cost: 10.85, profit: 2, marginPercent: 15.6, inferred: null });

  await setCost("LIDO-2-50", null);
  expect(await row("LIDO-2-50")).toMatchObject({ cost: null, profit: null, marginPercent: null });
});

async function signIn(base: Tester, email: string, clerkUserId: string) {
  await base.run(async (ctx) => {
    const customer = await ctx.db.query("storefrontCustomers").withIndex("by_email", (q) => q.eq("email", email)).unique();
    await ctx.db.patch(customer!._id, { clerkUserId });
  });
  return base.withIdentity({ subject: clerkUserId });
}

async function shopperPrices(shopper: Tester) {
  const read = await shopper.query(api.commerce.negotiatedPrices, {});
  if (read === null) return null;
  const codes = new Map((await shopper.run((ctx) => ctx.db.query("skus").collect())).map((sku) => [sku._id, sku.sku]));
  return {
    client: read.client,
    prices: read.prices.map(({ skuId, ...price }) => ({ sku: codes.get(skuId), ...price })).sort((a, b) => a.sku!.localeCompare(b.sku!)),
  };
}

test("a shopper reads their client's prices below active THS retail, and nothing once a SKU goes back to retail", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20], ["GAU-4X4-100", 1, 5]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  await setPrice(t, acme._id, "GLV-NIT-300", { kind: "staff", unitPrice: 12.85 });
  const ada = await signIn(base, "ada@acme.example", "user_ada");

  expect(await shopperPrices(ada)).toEqual({
    client: { name: "Acme" },
    prices: [
      { sku: "GAU-4X4-100", unitPrice: 5, retailPrice: 6.5 },
      { sku: "LIDO-2-50", unitPrice: 20, retailPrice: 29 },
    ],
  });

  await setPrice(t, acme._id, "GLV-NIT-300", { kind: "staff", unitPrice: 11 });
  await setPrice(t, acme._id, "GAU-4X4-100", { kind: "retail" });
  const lido = await skuId(t, "LIDO-2-50");
  await t.run(async (ctx) => {
    const listing = await ctx.db.query("storefrontListings").withIndex("by_sku", (q) => q.eq("skuId", lido)).first();
    await ctx.db.patch(listing!._id, { active: false });
  });
  await sync(t, [[2, { company: "Acme", email: "ada@acme.example", day: 2, lines: [["GAU-4X4-100", 1, 4]] }]]);

  expect((await shopperPrices(ada))!.prices).toEqual([{ sku: "GLV-NIT-300", unitPrice: 11, retailPrice: 12.85 }]);
});

test("a shopper with no customer record, no client, or an unapproved membership reads no prices", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [
    [1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }],
    [2, { email: "solo@example.com", lines: [["LIDO-2-50", 1, 20]] }],
  ]);
  const acme = (await clientNamed(t, "Acme"))!;
  const ada = await signIn(base, "ada@acme.example", "user_ada");
  const solo = await signIn(base, "solo@example.com", "user_solo");

  expect(await base.withIdentity({ subject: "user_nobody" }).query(api.commerce.negotiatedPrices, {})).toBeNull();
  expect(await solo.query(api.commerce.negotiatedPrices, {})).toBeNull();
  expect(await ada.query(api.commerce.negotiatedPrices, {})).not.toBeNull();
  for (const membership of [{ status: "pending", requestedAt: 1 }, { status: "declined", declinedAt: 1 }, undefined] as const) {
    await t.run((ctx) => ctx.db.patch(acme._id, { membership }));
    expect(await ada.query(api.commerce.negotiatedPrices, {})).toBeNull();
  }
  await expect(base.query(api.commerce.negotiatedPrices, {})).rejects.toThrow(/unauthenticated/);
});

async function wooBuyerOfAcme() {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const customersOf = (email: string) =>
    base.run((ctx) => ctx.db.query("storefrontCustomers").withIndex("by_email", (q) => q.eq("email", email)).collect());
  const [wooRow] = await customersOf("ada@acme.example");
  return { base, wooRow, customersOf };
}

const acmePrices = { client: { name: "Acme" }, prices: [{ sku: "LIDO-2-50", unitPrice: 20, retailPrice: 29 }] };

test("a Woo buyer's first sign-in with a verified email claims their Woo customer and reads their client's prices", async () => {
  const { base, wooRow, customersOf } = await wooBuyerOfAcme();
  expect(wooRow.clerkUserId).toBeUndefined();
  const ada = base.withIdentity({ subject: "user_ada", email: " Ada@Acme.Example ", emailVerified: true });

  const claimed = await ada.mutation(api.commerce.ensureCustomer, { email: "Ada@Acme.Example", firstName: "Ada" });
  expect(claimed).toMatchObject({ _id: wooRow._id, clerkUserId: "user_ada", email: "ada@acme.example", firstName: "Ada" });
  expect(await shopperPrices(ada)).toEqual(acmePrices);
  expect(await customersOf("ada@acme.example")).toHaveLength(1);

  expect((await ada.mutation(api.commerce.ensureCustomer, { email: "ada@acme.example" }))._id).toBe(wooRow._id);
  expect(await customersOf("ada@acme.example")).toHaveLength(1);
});

test("a sign-in whose email Clerk has not verified never claims a Woo customer", async () => {
  const { base, wooRow, customersOf } = await wooBuyerOfAcme();
  for (const [subject, emailVerified] of [["user_unverified", false], ["user_unknown", undefined]] as const) {
    const shopper = base.withIdentity({ subject, email: "ada@acme.example", emailVerified });
    const created = await shopper.mutation(api.commerce.ensureCustomer, { email: "ada@acme.example" });
    expect(created).toMatchObject({ clerkUserId: subject });
    expect(created._id).not.toBe(wooRow._id);
    expect(await shopper.query(api.commerce.negotiatedPrices, {})).toBeNull();
  }
  expect((await customersOf("ada@acme.example")).find((row) => row._id === wooRow._id)?.clerkUserId).toBeUndefined();
});

test("a Woo customer claimed by one Clerk user is never taken over by another with the same verified email", async () => {
  const { base, wooRow } = await wooBuyerOfAcme();
  const identity = { email: "ada@acme.example", emailVerified: true };
  const ada = base.withIdentity({ subject: "user_ada", ...identity });
  const imposter = base.withIdentity({ subject: "user_other", ...identity });
  await ada.mutation(api.commerce.ensureCustomer, { email: "ada@acme.example" });

  const other = await imposter.mutation(api.commerce.ensureCustomer, { email: "ada@acme.example" });
  expect(other._id).not.toBe(wooRow._id);
  expect(await imposter.query(api.commerce.negotiatedPrices, {})).toBeNull();
  expect(await ada.query(api.commerce.getCustomer, {})).toMatchObject({ _id: wooRow._id, clerkUserId: "user_ada" });
  expect(await shopperPrices(ada)).toEqual(acmePrices);
});

const buyerEmail = "buyer@example.com";
const sale: Sale = { email: buyerEmail, lines: [["GAU-4X4-100", 2, 6.5]] };
const buyerIdentity = { subject: "returning_buyer", email: "BUYER@Example.com", emailVerified: true };

async function orderNumbers(buyer: Tester) {
  const orders = await buyer.query(api.account.orders, { paginationOpts: { numItems: 10, cursor: null } });
  return orders.page.map((order) => order.orderNumber);
}

test.each([0, 844])("a verified login recovers Woo customer %i after an unverified visit", async (customer) => {
  const base = convexTest(schema, modules);
  await sync(await seeded(base), [[74001, { ...sale, customer }]]);
  const unverified = base.withIdentity({ ...buyerIdentity, emailVerified: false });
  const placeholder = await unverified.mutation(api.commerce.ensureCustomer, { email: buyerEmail });
  expect(await orderNumbers(unverified)).toEqual([]);
  const buyer = base.withIdentity(buyerIdentity);
  expect(await buyer.query(api.commerce.getCustomer, {})).toMatchObject({ _id: placeholder._id, canClaimHistory: true });
  const claimed = await buyer.mutation(api.commerce.ensureCustomer, { email: buyerIdentity.email });
  expect(await orderNumbers(buyer)).toEqual(["74001"]);
  expect(claimed).toMatchObject({ ordersCount: 1, totalSpent: 13, billing: { email: buyerEmail } });
  expect(await buyer.mutation(api.commerce.ensureCustomer, { email: buyerIdentity.email })).toMatchObject({
    _id: claimed._id, firstName: "buyer", lastName: "Buyer",
  });
  expect(await base.run((ctx) => ctx.db.query("storefrontCustomers").withIndex("by_email", q => q.eq("email", buyerEmail)).collect())).toHaveLength(1);
});

test("an import after the first visit waits for a verified identity, including on resync", async () => {
  const base = convexTest(schema, modules);
  const staff = await seeded(base);
  const unverified = base.withIdentity({ ...buyerIdentity, emailVerified: false });
  await unverified.mutation(api.commerce.ensureCustomer, { email: buyerEmail });
  await sync(staff, [[74001, sale]]);
  expect(await orderNumbers(unverified)).toEqual([]);
  const buyer = base.withIdentity(buyerIdentity);
  await buyer.mutation(api.commerce.ensureCustomer, { email: buyerEmail });
  await sync(staff, [[74001, sale], [74002, { ...sale, day: 2 }]]);
  expect(await orderNumbers(buyer)).toEqual(["74002", "74001"]);
});

test("a different verified email cannot recover an order by submitting its billing email", async () => {
  const base = convexTest(schema, modules);
  await sync(await seeded(base), [[74001, sale]]);
  const buyer = base.withIdentity({ ...buyerIdentity, email: "other@example.com" });
  await buyer.mutation(api.commerce.ensureCustomer, { email: buyerEmail });
  expect(await orderNumbers(buyer)).toEqual([]);
});

test("two Woo customer IDs sharing a mailbox stay separate until customer care reviews them", async () => {
  const base = convexTest(schema, modules);
  await sync(await seeded(base), [[74001, { ...sale, customer: 844 }], [74002, { ...sale, customer: 845 }]]);
  const buyer = base.withIdentity(buyerIdentity);
  await buyer.mutation(api.commerce.ensureCustomer, { email: buyerEmail });
  expect(await orderNumbers(buyer)).toEqual([]);
  const orders = await base.run(ctx => ctx.db.query("storefrontOrders").collect());
  expect(new Set(orders.map(order => order.customerId)).size).toBe(2);
  for (const order of orders) expect(await buyer.query(api.account.order, { orderId: order._id })).toBeNull();
});

test("two practices sharing an imported mailbox do not grant practice or order access on login", async () => {
  const base = convexTest(schema, modules);
  await sync(await seeded(base), [[74001, { ...sale, company: "Acme" }], [74002, { ...sale, company: "Bright" }]]);
  const buyer = base.withIdentity(buyerIdentity);
  await buyer.mutation(api.commerce.ensureCustomer, { email: buyerEmail });
  expect(await orderNumbers(buyer)).toEqual([]);
  expect(await buyer.query(api.account.portal, {})).toMatchObject({ kind: "no_client" });
});

test("verification keeps an existing profile with saved addresses, even with a matching Woo receipt", async () => {
  const base = convexTest(schema, modules);
  await sync(await seeded(base), [[74001, sale]]);
  const unverified = base.withIdentity({ ...buyerIdentity, emailVerified: false });
  const current = await unverified.mutation(api.commerce.ensureCustomer, { email: buyerEmail });
  const shipping = { ...wooOrder(1, sale).shipping, address1: "Saved address" };
  await unverified.mutation(api.commerce.saveAddresses, { shipping });
  const buyer = base.withIdentity(buyerIdentity);
  expect(await buyer.mutation(api.commerce.ensureCustomer, { email: buyerEmail })).toMatchObject({ _id: current._id, shipping });
  expect(await orderNumbers(buyer)).toEqual([]);
});

test("a cancelled order still belongs to the original profile even when its sales count is zero", async () => {
  const base = convexTest(schema, modules);
  await sync(await seeded(base), [[74001, sale]]);
  const unverified = base.withIdentity({ ...buyerIdentity, emailVerified: false });
  const current = await unverified.mutation(api.commerce.ensureCustomer, { email: buyerEmail });
  await base.run(async ctx => {
    const address = wooOrder(1, sale).shipping;
    await ctx.db.insert("storefrontOrders", {
      storefrontId: current.storefrontId, customerId: current._id, clerkUserId: buyerIdentity.subject,
      orderNumber: "SHOP-42", status: "cancelled", email: buyerEmail, total: 0, currency: "USD",
      billing: address, shipping: address, lineItems: [], createdAt: 1,
    });
  });
  const buyer = base.withIdentity(buyerIdentity);
  expect((await buyer.mutation(api.commerce.ensureCustomer, { email: buyerEmail }))._id).toBe(current._id);
  expect(await orderNumbers(buyer)).toEqual(["SHOP-42"]);
});

test("a guest import for a different practice does not extend an earlier buyer's access", async () => {
  const base = convexTest(schema, modules);
  const staff = await seeded(base);
  await sync(staff, [[74001, { ...sale, company: "Bright" }]]);
  const buyer = base.withIdentity(buyerIdentity);
  await buyer.mutation(api.commerce.ensureCustomer, { email: buyerEmail });
  expect(await orderNumbers(buyer)).toEqual(["74001"]);
  await sync(staff, [[74002, { ...sale, company: "Acme" }]]);
  expect(await orderNumbers(buyer)).toEqual(["74001"]);
  expect(await buyer.query(api.account.portal, {})).toMatchObject({ kind: "client", client: { name: "Bright" } });
});

test("a refresh converges, and a second refresh writes nothing", async () => {
  const t = await seeded();
  await sync(t, [
    [1, { company: "Acme", email: "ada@acme.example", customer: 6, lines: [["LIDO-2-50", 1, 20], ["GAU-4X4-100", 1, 5]] }],
  ]);
  const acme = (await clientNamed(t, "Acme"))!;
  await t.run(async (ctx) => {
    await ctx.db.patch(acme._id, { orderStats: undefined, company: undefined });
    const [first] = await ctx.db.query("clientPrices").collect();
    await ctx.db.delete(first._id);
    const ada = await ctx.db.query("storefrontCustomers").withIndex("by_email", (q) => q.eq("email", "ada@acme.example")).unique();
    await ctx.db.patch(ada!._id, { clientId: undefined });
  });

  expect(await t.mutation(internal.clients.refresh, { clientId: acme._id })).toEqual({ client: 1, users: 1, prices: 1 });
  const once = await clientNamed(t, "Acme");
  expect(await t.mutation(internal.clients.refresh, { clientId: acme._id })).toEqual({ client: 0, users: 0, prices: 0 });
  expect(await clientNamed(t, "Acme")).toEqual(once);
  expect(once).toMatchObject({ orderStats: { orderCount: 1, totalSpent: 25 }, users: [{ email: "ada@acme.example" }] });
  expect(once!.prices).toHaveLength(2);
});

test("a non-sale order joins an existing client but never creates one", async () => {
  const t = await seeded();
  await sync(t, [
    [1, { company: "Lone Co", email: "lone@example.com", status: "failed", lines: [["LIDO-2-50", 1, 20]] }],
    [2, { company: "Acme", email: "ada@acme.example", lines: [["GAU-4X4-100", 1, 5]] }],
    [3, { company: "Acme", email: "ada@acme.example", status: "cancelled", day: 2, lines: [["LIDO-2-50", 1, 20]] }],
    [4, { company: "Newco", email: "new@newco.example", status: "failed", day: 3, lines: [["LIDO-2-50", 1, 20]] }],
    [5, { company: "Newco", email: "new@newco.example", day: 4, lines: [["GAU-4X4-100", 1, 5]] }],
  ]);

  expect(await clientNamed(t, "Lone Co")).toBeNull();
  const acme = (await clientNamed(t, "Acme"))!;
  expect(acme.orders.map((order) => [order.number, order.status.value])).toEqual([
    ["3", "cancelled"],
    ["2", "completed"],
  ]);
  expect(acme.orderStats).toMatchObject({ orderCount: 1, totalSpent: 5 });
  expect(prices(acme)).toEqual([{ sku: "GAU-4X4-100", unitPrice: 5, kind: "order_history" }]);
  expect((await clientNamed(t, "Newco"))!.orders.map((order) => order.number)).toEqual(["5", "4"]);
});

async function derived(t: Tester) {
  const rows = await t.query(api.clients.directory, {});
  return await Promise.all(
    rows.map(async (row) => {
      const detail = (await t.query(api.clients.detail, { clientId: row._id }))!;
      return {
        name: detail.name,
        companyNames: detail.companyNames,
        orderStats: detail.orderStats,
        company: detail.company,
        users: detail.users.map((user) => user.email),
        orders: detail.orders.map((order) => order.number),
        prices: detail.prices.map(({ sku, unitPrice, orderNumber }) => ({ sku, unitPrice, orderNumber })),
      };
    }),
  );
}

async function runBackfill(t: Tester, dryRun: boolean) {
  const tallies = [];
  for (const phase of ["sales", "orders", "clients"] as const) {
    let cursor: string | null = null;
    for (;;) {
      const result: { tally: Record<string, number>; continueCursor: string; isDone: boolean } = await t.mutation(
        internal.migrations.backfillClients,
        { phase, dryRun, cursor },
      );
      tallies.push({ phase, ...result.tally });
      if (result.isDone) break;
      cursor = result.continueCursor;
    }
  }
  return tallies;
}

test("the backfill derives the clients the sync derives, writes nothing on a dry run, and nothing on a rerun", async () => {
  const t = await seeded();
  await sync(t, [
    [1, { company: "Newco", email: "new@newco.example", status: "failed", lines: [["LIDO-2-50", 1, 20]] }],
    [2, { company: "Acme", email: "ada@acme.example", customer: 6, day: 2, lines: [["LIDO-2-50", 1, 20]] }],
    [3, { company: "Newco", email: "new@newco.example", day: 3, lines: [["GAU-4X4-100", 1, 5]] }],
    [4, { company: "Acme Inc", email: "jeremy.janke@totalhealth.supply", day: 4, lines: [["GAU-4X4-100", 3, 6]] }],
  ]);
  const fromSync = await derived(t);

  await t.run(async (ctx) => {
    for (const table of ["clientPrices", "clientCompanyNames"] as const) {
      for (const row of await ctx.db.query(table).collect()) await ctx.db.delete(row._id);
    }
    for (const client of await ctx.db.query("clients").collect()) if (client.membership) await ctx.db.delete(client._id);
    for (const order of await ctx.db.query("storefrontOrders").collect()) await ctx.db.patch(order._id, { clientId: undefined });
    for (const customer of await ctx.db.query("storefrontCustomers").collect()) await ctx.db.patch(customer._id, { clientId: undefined });
  });
  const cleared = await derived(t);

  await runBackfill(t, true);
  expect(await derived(t)).toEqual(cleared);

  await runBackfill(t, false);
  expect(await derived(t)).toEqual(fromSync);

  const rerun = await runBackfill(t, false);
  expect(rerun.filter((row) => row.phase === "clients")).toEqual([
    expect.objectContaining({ client: 0, users: 0, prices: 0 }),
  ]);
  expect(await derived(t)).toEqual(fromSync);
});

function invite(t: Tester, clientId: Id<"clients">, email: string) {
  return t.mutation(internal.clients.inviteUser, { actor, clientId, email });
}

async function refusal(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(ConvexError);
    const data = (error as ConvexError<unknown>).data;
    return (typeof data === "string" ? JSON.parse(data) : data) as { code: string; message: string };
  }
  throw new Error("expected a refusal");
}

async function linkRows(t: Tester, email: string) {
  return await t.run((ctx) => ctx.db.query("clientUserLinks").withIndex("by_email", (q) => q.eq("email", email)).collect());
}

test("an invited shopper reads the client's prices on sign-in, before any customer row, and a refresh leaves the link", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  expect(await invite(t, acme._id, " Buyer@Elsewhere.Test ")).toEqual({ email: "buyer@elsewhere.test" });

  const buyer = base.withIdentity({ subject: "user_buyer", email: "buyer@elsewhere.test", emailVerified: true });
  expect(await buyer.query(api.commerce.getCustomer, {})).toBeNull();
  expect(await shopperPrices(buyer)).toEqual(acmePrices);
  const linked = await linkRows(t, "buyer@elsewhere.test");
  expect(linked).toHaveLength(1);

  await t.mutation(internal.clients.refresh, { clientId: acme._id });
  await sync(t, [[2, { company: "Acme", email: "ada@acme.example", day: 2, lines: [["GAU-4X4-100", 1, 5]] }]]);
  expect(await linkRows(t, "buyer@elsewhere.test")).toEqual(linked);
  expect((await shopperPrices(buyer))!.client).toEqual({ name: "Acme" });
  expect((await clientNamed(t, "Acme"))!.users).toContainEqual(
    expect.objectContaining({ email: "buyer@elsewhere.test", signedIn: false, ordersCount: 0, link: { via: "invite", at: linked[0].status.at } }),
  );
});

test("an unverified email, or a different verified email passed the invited address, reads no client prices", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  await invite(t, acme._id, "buyer@elsewhere.test");

  const unverified = base.withIdentity({ subject: "user_unverified", email: "buyer@elsewhere.test", emailVerified: false });
  expect(await unverified.query(api.commerce.negotiatedPrices, {})).toBeNull();
  await unverified.mutation(api.commerce.ensureCustomer, { email: "buyer@elsewhere.test" });
  expect(await unverified.query(api.commerce.negotiatedPrices, {})).toBeNull();

  const imposter = base.withIdentity({ subject: "user_imposter", email: "imposter@gmail.com", emailVerified: true });
  const created = await imposter.mutation(api.commerce.ensureCustomer, { email: "buyer@elsewhere.test" });
  expect(created.email).toBe("buyer@elsewhere.test");
  expect(await imposter.query(api.commerce.negotiatedPrices, {})).toBeNull();
  expect(await linkRows(t, "imposter@gmail.com")).toEqual([]);
  expect(await linkRows(t, "buyer@elsewhere.test")).toHaveLength(1);
});

test("domain matching lists approved practices without auto-requesting, and requestToJoin creates one request", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  await t.run(async (ctx) => {
    const pendingId = await ctx.db.insert("clients", {
      slug: "acme-pending",
      name: "Acme Pending",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      membership: { status: "pending", requestedAt: 1 },
    });
    const storefront = (await ctx.db.query("storefronts").withIndex("by_slug", (q) => q.eq("slug", "ths")).unique())!;
    await ctx.db.insert("storefrontCustomers", {
      storefrontId: storefront._id,
      email: "other@acme.example",
      ordersCount: 0,
      totalSpent: 0,
      clientId: pendingId,
    });
  });

  for (const [subject, email] of [
    ["user_gmail", "person@gmail.com"],
    ["user_staff_shopper", "person@totalhealth.supply"],
  ] as const) {
    const shopper = base.withIdentity({ subject, email, emailVerified: true });
    await shopper.mutation(api.commerce.ensureCustomer, { email });
    expect(await shopper.query(api.members.domainMatches, {})).toEqual([]);
    expect(await linkRows(t, email)).toEqual([]);
  }

  const bob = base.withIdentity({ subject: "user_bob", email: "bob@acme.example", emailVerified: true });
  await bob.mutation(api.commerce.ensureCustomer, { email: "bob@acme.example", firstName: "Bob" });
  expect(await linkRows(t, "bob@acme.example")).toEqual([]);
  expect(await bob.query(api.members.domainMatches, {})).toEqual([{ clientId: acme._id, name: "Acme", city: "Austin", state: "TX" }]);

  // Choosing Acme creates one requested link; repeating it is idempotent.
  expect(await bob.mutation(api.members.requestToJoin, { clientId: acme._id })).toEqual({ clientId: acme._id, name: "Acme" });
  expect(await bob.mutation(api.members.requestToJoin, { clientId: acme._id })).toEqual({ clientId: acme._id, name: "Acme" });

  const detail = (await clientNamed(t, "Acme"))!;
  expect(detail.requests).toEqual([{ email: "bob@acme.example", name: "Bob", requestedAt: expect.any(Number) }]);
  expect(detail.users.map((user) => user.email)).toEqual(["ada@acme.example"]);
  expect((await clientNamed(t, "Acme Pending"))!.requests).toEqual([]);
  const directory = (await t.query(api.clients.directory, {})).find((row) => row.name === "Acme");
  expect(directory).toMatchObject({ users: 1, requests: 1 });
  expect(await bob.query(api.commerce.negotiatedPrices, {})).toBeNull();
});

test("a domain shared by two clients lets the shopper pick one, leaving the other untouched until chosen", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [
    [1, { company: "Rume East", email: "a@rume.example", lines: [["LIDO-2-50", 1, 20]] }],
    [2, { company: "Rume West", email: "b@rume.example", lines: [["LIDO-2-50", 1, 18]] }],
  ]);
  const shopper = base.withIdentity({ subject: "user_cee", email: "c@rume.example", emailVerified: true });
  await shopper.mutation(api.commerce.ensureCustomer, { email: "c@rume.example", firstName: "Cee" });

  const east = (await clientNamed(t, "Rume East"))!;
  const west = (await clientNamed(t, "Rume West"))!;
  expect(east.requests).toEqual([]);
  expect(west.requests).toEqual([]);
  expect(await shopper.query(api.members.domainMatches, {})).toEqual([
    { clientId: east._id, name: "Rume East", city: "Austin", state: "TX" },
    { clientId: west._id, name: "Rume West", city: "Austin", state: "TX" },
  ]);

  // Shopper chooses Rume East only.
  await shopper.mutation(api.members.requestToJoin, { clientId: east._id });
  expect((await clientNamed(t, "Rume East"))!.requests).toEqual([expect.objectContaining({ email: "c@rume.example", name: "Cee" })]);
  expect((await clientNamed(t, "Rume West"))!.requests).toEqual([]);
  expect(await shopper.query(api.commerce.negotiatedPrices, {})).toBeNull();

  // Shopper can also ask to join Rume West if they want both, or leave it untouched.
  await shopper.mutation(api.members.requestToJoin, { clientId: west._id });
  expect((await clientNamed(t, "Rume West"))!.requests).toEqual([expect.objectContaining({ email: "c@rume.example", name: "Cee" })]);

  expect(await refusal(() => t.mutation(internal.clients.removeUser, { actor, clientId: east._id, email: "c@rume.example" }))).toMatchObject({
    code: "not_found",
  });
  await t.mutation(internal.clients.approveUser, { actor, clientId: east._id, email: " C@Rume.Example " });

  const approved = (await clientNamed(t, "Rume East"))!;
  expect(approved.requests).toEqual([]);
  expect(approved.users).toContainEqual(expect.objectContaining({ email: "c@rume.example", link: { via: "request", at: expect.any(Number) } }));
  expect((await clientNamed(t, "Rume West"))!.requests).toEqual([expect.objectContaining({ email: "c@rume.example" })]);
  expect((await clientNamed(t, "Rume West"))!.users.map((user) => user.email)).toEqual(["b@rume.example"]);
  expect((await shopperPrices(shopper))!.client).toEqual({ name: "Rume East" });

  await t.mutation(internal.clients.approveUser, { actor, clientId: west._id, email: "c@rume.example" });
  expect((await clientNamed(t, "Rume East"))!.users.map((user) => user.email)).toContain("c@rume.example");
  expect((await clientNamed(t, "Rume West"))!.users.map((user) => user.email)).toEqual(["b@rume.example", "c@rume.example"]);
  expect((await clientNamed(t, "Rume West"))!.requests).toEqual([]);
});

test("declining a request leaves the shopper unlinked", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  const bob = base.withIdentity({ subject: "user_bob", email: "bob@acme.example", emailVerified: true });
  await bob.mutation(api.commerce.ensureCustomer, { email: "bob@acme.example" });
  await bob.mutation(api.members.requestToJoin, { clientId: acme._id });
  await t.mutation(internal.clients.declineUser, { actor, clientId: acme._id, email: "bob@acme.example" });

  expect(await bob.query(api.commerce.negotiatedPrices, {})).toBeNull();
  expect((await clientNamed(t, "Acme"))!.requests).toEqual([]);
  expect((await clientNamed(t, "Acme"))!.users.map((user) => user.email)).toEqual(["ada@acme.example"]);
  expect(await linkRows(t, "bob@acme.example")).toEqual([
    expect.objectContaining({ status: expect.objectContaining({ kind: "declined", by: actor.userId }) }),
  ]);
  expect(await refusal(() => t.mutation(internal.clients.approveUser, { actor, clientId: acme._id, email: "bob@acme.example" }))).toMatchObject({
    code: "not_found",
  });
  expect(await invite(t, acme._id, "bob@acme.example")).toMatchObject({ email: "bob@acme.example" });
  expect((await shopperPrices(bob))!.client).toEqual({ name: "Acme" });
});

test("removing a staff link falls back to the shopper's order-history client, and removing that leaves no client", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [
    [1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }],
    [2, { company: "Bright", email: "bright@bright.example", lines: [["GAU-4X4-100", 1, 5]] }],
  ]);
  const acme = (await clientNamed(t, "Acme"))!;
  const bright = (await clientNamed(t, "Bright"))!;
  await base.run(async (ctx) => {
    const ada = await ctx.db.query("storefrontCustomers").withIndex("by_email", (q) => q.eq("email", "ada@acme.example")).unique();
    await ctx.db.patch(ada!._id, { clerkUserId: "user_ada" });
  });
  const ada = base.withIdentity({ subject: "user_ada", email: "ada@acme.example", emailVerified: true });
  expect(await shopperPrices(ada)).toEqual(acmePrices);

  await invite(t, bright._id, "ada@acme.example");
  expect((await shopperPrices(ada))!.client).toEqual({ name: "Bright" });
  const customer = await base.run((ctx) =>
    ctx.db.query("storefrontCustomers").withIndex("by_email", (q) => q.eq("email", "ada@acme.example")).unique(),
  );
  expect(customer?.clientId).toBe(acme._id);

  await t.mutation(internal.clients.removeUser, { actor, clientId: bright._id, email: "ada@acme.example" });
  expect(await linkRows(t, "ada@acme.example")).toEqual([
    expect.objectContaining({ clientId: bright._id, status: expect.objectContaining({ kind: "removed", by: actor.userId }) }),
  ]);
  expect(await shopperPrices(ada)).toEqual(acmePrices);
  expect(
    (await base.run((ctx) => ctx.db.query("storefrontCustomers").withIndex("by_email", (q) => q.eq("email", "ada@acme.example")).unique()))?.clientId,
  ).toBe(acme._id);

  await t.mutation(internal.clients.removeUser, { actor, clientId: acme._id, email: "ada@acme.example" });
  expect(await shopperPrices(ada)).toBeNull();
  expect((await clientNamed(t, "Acme"))!.users).toEqual([]);
  await sync(t, [[3, { company: "Acme", email: "ada@acme.example", day: 3, lines: [["LIDO-2-50", 1, 20]] }]]);
  expect((await clientNamed(t, "Acme"))!.users).toEqual([]);
  expect(await shopperPrices(ada)).toBeNull();
  expect(await refusal(() => t.mutation(internal.clients.removeUser, { actor, clientId: acme._id, email: "ada@acme.example" }))).toMatchObject({
    code: "not_found",
  });

  await invite(t, acme._id, "ada@acme.example");
  expect((await clientNamed(t, "Acme"))!.users).toEqual([expect.objectContaining({ email: "ada@acme.example", link: expect.objectContaining({ via: "invite" }) })]);
  expect(await shopperPrices(ada)).toEqual(acmePrices);
});

test("invite refuses a staff email, a client without an approved membership, and a malformed email, links one email to several clients, and repeating it changes nothing", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [[1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }]]);
  const acme = (await clientNamed(t, "Acme"))!;
  const bright = await t.run((ctx) =>
    ctx.db.insert("clients", {
      slug: "bright",
      name: "Bright",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      membership: { status: "approved", approvedAt: 1, basis: "staff" },
    }),
  );
  const outsider = await t.run((ctx) =>
    ctx.db.insert("clients", {
      slug: "outsider",
      name: "Outsider",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
    }),
  );
  const pending = await t.run((ctx) =>
    ctx.db.insert("clients", {
      slug: "pending",
      name: "Pending",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      membership: { status: "pending", requestedAt: 1 },
    }),
  );

  expect(await refusal(() => invite(t, acme._id, " Staff@TotalHealth.Supply "))).toMatchObject({ code: "staff_email" });
  expect(await refusal(() => invite(t, outsider, "ada@acme.example"))).toMatchObject({ code: "no_membership" });
  expect(await refusal(() => invite(t, pending, "ada@acme.example"))).toMatchObject({ code: "no_membership" });
  for (const email of ["", " ", "ada", "ada@", "@acme.example", "ada@acme", "ada @acme.example"]) {
    expect(await refusal(() => invite(t, acme._id, email))).toMatchObject({ code: "invalid_email" });
  }

  let now = 1_700_000_000_000;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
  try {
    expect(await invite(t, acme._id, "ada@acme.example")).toEqual({ email: "ada@acme.example" });
    const first = await linkRows(t, "ada@acme.example");
    now += 60_000;
    expect(await invite(t, acme._id, " Ada@Acme.Example ")).toEqual({ email: "ada@acme.example" });
    expect(await linkRows(t, "ada@acme.example")).toEqual(first);
  } finally {
    clock.mockRestore();
  }

  await invite(t, bright, "ada@acme.example");
  expect((await linkRows(t, "ada@acme.example")).map((row) => [row.clientId, row.status.kind]).sort()).toEqual(
    [
      [acme._id, "linked"],
      [bright, "linked"],
    ].sort(),
  );
});

test("detail and directory count users and requests, and a user linked to another client stays a user of their order-history client", async () => {
  const base = convexTest(schema, modules);
  const t = await seeded(base);
  await sync(t, [
    [1, { company: "Acme", email: "ada@acme.example", lines: [["LIDO-2-50", 1, 20]] }],
    [2, { company: "Bright", email: "bright@bright.example", lines: [["GAU-4X4-100", 1, 5]] }],
  ]);
  const ada = await t.run((ctx) => ctx.db.query("storefrontCustomers").withIndex("by_email", (q) => q.eq("email", "ada@acme.example")).unique());
  expect((await clientNamed(t, "Acme"))!.users).toEqual([
    expect.objectContaining({ _id: ada!._id, email: "ada@acme.example", link: null, signedIn: false }),
  ]);
  expect((await clientNamed(t, "Acme"))!.requests).toEqual([]);
  expect((await t.query(api.clients.directory, {})).find((row) => row.name === "Acme")).toMatchObject({ users: 1, requests: 0 });

  const bob = base.withIdentity({ subject: "user_bob", email: "bob@acme.example", emailVerified: true });
  await bob.mutation(api.commerce.ensureCustomer, { email: "bob@acme.example", firstName: "Bob", lastName: "Ng" });
  const acme = (await clientNamed(t, "Acme"))!;
  await bob.mutation(api.members.requestToJoin, { clientId: acme._id });
  expect((await clientNamed(t, "Acme"))!.requests).toEqual([
    { email: "bob@acme.example", name: "Bob Ng", requestedAt: expect.any(Number) },
  ]);
  expect((await t.query(api.clients.directory, {})).find((row) => row.name === "Acme")).toMatchObject({ users: 1, requests: 1 });

  const bright = (await clientNamed(t, "Bright"))!;
  await invite(t, bright._id, "ada@acme.example");
  expect((await clientNamed(t, "Acme"))!.users).toEqual([expect.objectContaining({ _id: ada!._id, customerId: ada!._id, link: null })]);
  expect((await clientNamed(t, "Acme"))!.requests.map((request) => request.email)).toEqual(["bob@acme.example"]);
  const both = (await clientNamed(t, "Bright"))!.users;
  expect(both.map((user) => user.email)).toEqual(["ada@acme.example", "bright@bright.example"]);
  expect(both[0]).toMatchObject({ _id: ada!._id, link: { via: "invite", at: expect.any(Number) }, ordersCount: ada!.ordersCount });
  expect(both[1]).toMatchObject({ email: "bright@bright.example", link: null });
  const directory = await t.query(api.clients.directory, {});
  expect(directory.find((row) => row.name === "Acme")).toMatchObject({ users: 1, requests: 1 });
  expect(directory.find((row) => row.name === "Bright")).toMatchObject({ users: 2, requests: 0 });
});

/** The stamp of the state's license as staff would see it, or null when it has none. */
async function stampOf(t: Tester, clientId: Id<"clients">, state: string) {
  return await t.run(async (ctx) => (await ctx.db.get(clientId))!.licenses?.find((license) => license.state === state)?.review.at ?? null);
}

async function scheduledMail(t: Tester) {
  return await t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name === "memberMail:send")
      .map((job) => (job.args[0] as { event: { kind: string; to?: string } }).event),
  );
}

test("verifying a state twice keeps one license with the second values, mails each user, and revoking ends Rx approval the same day", async () => {
  const t = await seeded();
  await sync(t, [[1, { company: "Acme Clinic", email: "ada@acme.example", customer: 6, lines: [["GLV-NIT-300", 1, 10]] }]]);
  const { _id: clientId } = (await clientNamed(t, "Acme Clinic"))!;
  const verify = { actor, clientId, state: "tx", number: "D-1", expiresOn: "2030-06-30", note: "TX board site", reviewedAt: null };
  await t.mutation(internal.clients.verifyLicense, verify);
  const reviewedAt = await stampOf(t, clientId, "TX");
  await t.mutation(internal.clients.verifyLicense, { ...verify, number: "D-2", expiresOn: "2031-01-31", reviewedAt });

  const detail = (await clientNamed(t, "Acme Clinic"))!;
  expect(detail.rx.licenses).toEqual([
    expect.objectContaining({ state: "TX", number: "D-2", review: expect.objectContaining({ status: "verified", by: "user_staff", expiresOn: "2031-01-31" }) }),
  ]);
  expect(detail.rx.standing).toMatchObject({ approved: [{ state: "TX", expiresOn: "2031-01-31" }], todo: null });
  expect((await scheduledMail(t)).filter((mail) => mail.kind === "rx_approved").map((mail) => mail.to)).toEqual([
    "ada@acme.example",
    "ada@acme.example",
  ]);

  await t.mutation(internal.clients.revokeLicense, {
    actor,
    clientId,
    state: "TX",
    reason: "Board shows it suspended",
    reviewedAt: (await stampOf(t, clientId, "TX"))!,
  });
  const after = (await clientNamed(t, "Acme Clinic"))!;
  expect(after.rx.standing.approved).toEqual([]);
  const { rxAccess, businessDay } = await import("./lib/licenses");
  const licenses = await t.run(async (ctx) => (await ctx.db.get(clientId))!.licenses!);
  expect(rxAccess(licenses, "TX", businessDay(Date.now()))).toEqual({ kind: "denied", reason: "not_approved" });
  expect(after.rx.licenses[0].history.map((row) => [row.number, row.review.status])).toEqual([
    ["D-1", "verified"],
    ["D-2", "verified"],
  ]);
});

test("decline refuses a verified license, and verify refuses an expiry in the past", async () => {
  const t = await seeded();
  await sync(t, [[1, { company: "Acme Clinic", email: "ada@acme.example", customer: 6, lines: [["GLV-NIT-300", 1, 10]] }]]);
  const { _id: clientId } = (await clientNamed(t, "Acme Clinic"))!;
  await t.mutation(internal.clients.verifyLicense, { actor, clientId, state: "TX", number: "D-1", expiresOn: "2030-06-30", reviewedAt: null });
  const code = (error: unknown) => {
    expect(error).toBeInstanceOf(ConvexError);
    const data = (error as ConvexError<unknown>).data;
    return (typeof data === "string" ? JSON.parse(data) : data).code;
  };
  const reviewedAt = (await stampOf(t, clientId, "TX"))!;
  const decline = await t.mutation(internal.clients.declineLicense, { actor, clientId, state: "TX", reason: "No", reviewedAt }).catch((error) => error);
  expect(code(decline)).toBe("not_requested");
  const past = await t
    .mutation(internal.clients.verifyLicense, { actor, clientId, state: "OK", number: "O-1", expiresOn: "2020-01-01", reviewedAt: null })
    .catch((error) => error);
  expect(code(past)).toBe("expired");
  expect((await clientNamed(t, "Acme Clinic"))!.rx.licenses.map((license) => license.state)).toEqual(["TX"]);
});

test("Rx history appears after a refresh with a provider-only sale line, stays absent without one, and makes License needed", async () => {
  const t = await seeded();
  await sync(t, [
    [1, { company: "Acme Clinic", email: "ada@acme.example", customer: 6, lines: [["GLV-NIT-300", 1, 10]] }],
    [2, { company: "Rx Clinic", email: "rx@clinic.example", customer: 7, day: 3, lines: [["LIDO-2-50", 1, 10], ["GLV-NIT-300", 1, 10]] }],
    [3, { company: "Rx Clinic", email: "rx@clinic.example", customer: 7, day: 9, lines: [["LIDO-2-50", 2, 10]] }],
  ]);
  const directory = await t.query(api.clients.directory, {});
  const acme = directory.find((row) => row.name === "Acme Clinic")!;
  const rx = directory.find((row) => row.name === "Rx Clinic")!;
  expect(acme.rx).toEqual({ approved: [], requested: [], renewing: [], renewalDeclined: [], expired: [], closed: [], todo: null, history: null });
  expect(rx.rx).toEqual({
    approved: [],
    requested: [],
    renewing: [],
    renewalDeclined: [],
    expired: [],
    closed: [],
    todo: "add_license",
    history: { orderCount: 2, lastOrderAt: Date.UTC(2026, 9, 9) },
  });
  expect(await t.run(async (ctx) => "rxHistory" in (await ctx.db.get(acme._id))!)).toBe(false);

  await t.mutation(internal.clients.verifyLicense, { actor, clientId: rx._id, state: "TX", number: "D-9", expiresOn: "2030-06-30", reviewedAt: null });
  const approved = (await t.query(api.clients.directory, {})).find((row) => row.name === "Rx Clinic")!;
  expect(approved.rx).toMatchObject({ approved: [{ state: "TX" }], todo: null });

  const dry = await t.mutation(internal.migrations.backfillRxHistory, { dryRun: false });
  expect(dry.tally).toMatchObject({ withRx: 1, changed: 0 });
});

test("upgrading licenses marks pre-cause membership closures, writes nothing on a dry run, and nothing on a rerun", async () => {
  const t = await seeded();
  const review = { status: "declined" as const, at: 1, by: "user_staff", reason: "Not on the board" };
  const held = { status: "declined" as const, at: 3, by: "user_staff", reason: MEMBERSHIP_DECLINED_RX_REASON };
  const before = [
    { state: "OK", number: "O-1", review: held, history: [{ number: "O-1", review: { ...held, at: 2 } }] },
    { state: "TX", number: "D-2", review: { status: "requested" as const, at: 2, by: "a@x.example" }, history: [{ review }] },
  ];
  const clientId = await t.run((ctx) =>
    ctx.db.insert("clients", {
      slug: "old-shape",
      name: "Old Shape",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      licenses: before,
    }),
  );
  const stored = async () => (await t.run(async (ctx) => (await ctx.db.get(clientId))!.licenses))!;

  expect((await t.query(api.clients.detail, { clientId }))!.rx.licenses[1].history).toEqual([
    { number: null, practitioner: null, document: null, review },
  ]);
  expect((await t.mutation(internal.migrations.upgradeLicenses, {})).tally).toMatchObject({ changed: 1 });
  expect(await stored()).toEqual(before);
  await t.mutation(internal.migrations.upgradeLicenses, { dryRun: false });
  const marked = { ...held, cause: "membership" };
  expect(await stored()).toEqual([
    { state: "OK", number: "O-1", review: marked, history: [{ number: "O-1", review: { ...marked, at: 2 } }] },
    before[1],
  ]);
  expect((await t.mutation(internal.migrations.upgradeLicenses, { dryRun: false })).tally).toMatchObject({ changed: 0 });
});

test("an imported receipt at a staff mailbox cannot be claimed by a shopper", async () => {
  const base = convexTest(schema, modules);
  const email = "training@totalhealth.supply";
  await sync(await seeded(base), [[74001, { ...sale, email }]]);
  const buyer = base.withIdentity({ ...buyerIdentity, email });
  await buyer.mutation(api.commerce.ensureCustomer, { email });
  expect(await orderNumbers(buyer)).toEqual([]);
});
