import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ORDER_HISTORY_SCAN_LIMIT } from "./lib/orderHistory";
import schema from "./schema";
const modules = import.meta.glob("./**/!(*.*.*)*.*s");
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const identity = (subject: string) => ({
  subject,
  email: `${subject}@practice.example`,
  emailVerified: true,
});
async function setup() {
  const t = convexTest(schema, modules);
  await t.withIdentity(STAFF).mutation(internal.seed.demo, {});
  const me = t.withIdentity(identity("me"));
  const joined = await me.mutation(api.members.join, {
    signup: {
      name: "Practice",
      licenseNumber: "123",
      licenseState: "TX",
      phone: "5125550100",
      address: {
        address1: "1 Main",
        city: "Austin",
        state: "TX",
        postcode: "78701",
      },
      referral: { source: "search" },
    },
    savedSkuIds: [],
  });
  return { t, me, clientId: joined.clientId };
}
test("portal frames and invitation authority follow membership and inviter", async () => {
  const { t, me, clientId } = await setup();
  const other = t.withIdentity(identity("other"));
  expect(await other.query(api.account.portal, {})).toEqual({
    kind: "signed_out_of_shop",
  });
  await expect(
    me.mutation(api.account.inviteUser, { email: "other@practice.example" }),
  ).rejects.toThrow(/no_membership/);
  await t.run((ctx) =>
    ctx.db.patch(clientId, {
      membership: { status: "approved", approvedAt: 1, basis: "staff" },
    }),
  );
  expect(
    await me.mutation(api.account.inviteUser, {
      email: "Other@practice.example",
    }),
  ).toEqual({ email: "other@practice.example", already: false });
  expect(
    await me.mutation(api.account.inviteUser, {
      email: "other@practice.example",
    }),
  ).toMatchObject({ already: true });
  await expect(
    other.mutation(api.account.removeUser, { email: "me@practice.example" }),
  ).rejects.toThrow(/forbidden/);
  expect(
    (await me.query(api.account.team, {})).find(
      (r) => r.email === "other@practice.example",
    )?.canRemove,
  ).toBe(true);
  await me.mutation(api.account.removeUser, {
    email: "other@practice.example",
  });
  expect(await other.query(api.account.team, {})).toEqual([]);
});
test("client orders include colleagues and exclude strangers in list and detail", async () => {
  const { t, me, clientId } = await setup();
  const address = {
    firstName: "A",
    lastName: "Buyer",
    address1: "1 Main",
    city: "Austin",
    state: "TX",
    postcode: "78701",
    country: "US",
  };
  const ids = await t.run(async (ctx) => {
    const customer = await ctx.db.query("storefrontCustomers").first();
    if (!customer) throw new Error("missing customer");
    const colleague = await ctx.db.insert("storefrontCustomers", {
      storefrontId: customer.storefrontId,
      email: "colleague@example.com",
      ordersCount: 0,
      totalSpent: 0,
    });
    const insert = (shared: boolean) =>
      ctx.db.insert("storefrontOrders", {
        storefrontId: customer.storefrontId,
        customerId: colleague,
        ...(shared ? { clientId } : {}),
        orderNumber: shared ? "SHARED" : "PRIVATE",
        status: "completed",
        email: "colleague@example.com",
        total: 10,
        currency: "USD",
        billing: address,
        shipping: address,
        lineItems: [],
        createdAt: 1,
      });
    return { shared: await insert(true), private: await insert(false) };
  });
  const orders = await me.query(api.account.orders, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(orders.page.map((o) => o._id)).toEqual([ids.shared]);
  expect(
    (await me.query(api.account.order, { orderId: ids.shared }))?.placedBy.isMe,
  ).toBe(false);
  expect(
    await me.query(api.account.order, { orderId: ids.private }),
  ).toBeNull();
});
test("catalog combines saved, requested and approved negotiated rows", async () => {
  const { t, me, clientId } = await setup();
  const skuId = await t.run(
    async (ctx) =>
      (await ctx.db
        .query("storefrontListings")
        .filter((q) => q.eq(q.field("active"), true))
        .first())!.skuId,
  );
  await me.mutation(api.members.saveProduct, { skuId });
  expect((await me.query(api.account.catalog, {})).rows[0]?.price.kind).toBe(
    "none",
  );
  await me.mutation(api.members.requestPrices, {});
  expect((await me.query(api.account.catalog, {})).rows[0]?.price.kind).toBe(
    "requested",
  );
  await t.run(async (ctx) => {
    await ctx.db.patch(clientId, {
      membership: { status: "approved", approvedAt: 1, basis: "staff" },
    });
    await ctx.db.insert("clientPrices", {
      clientId,
      skuId,
      unitPrice: 0.01,
      basis: { kind: "staff", setAt: 1 },
    });
  });
  expect((await me.query(api.account.catalog, {})).rows[0]?.price).toEqual({
    kind: "negotiated",
    unitPrice: 0.01,
  });
});

test("checkout links a client only from verified identity and invoice excludes drafts", async () => {
  const { t, me, clientId } = await setup();
  const address = {
    firstName: "A",
    lastName: "Buyer",
    address1: "1 Main",
    city: "Austin",
    state: "TX",
    postcode: "78701",
    country: "US",
  };
  const checkout = {
    clerkUserId: "new_colleague",
    email: "me@practice.example",
    squarePaymentId: "unverified",
    environment: "sandbox" as const,
    total: 12.85,
    paymentStatus: "COMPLETED",
    billing: address,
    shipping: address,
    lineItems: [
      {
        sku: "GLV-NIT-300",
        title: "Gloves",
        slug: "gloves",
        quantity: 1,
        unitPrice: 12.85,
        lineTotal: 12.85,
        purchaseType: "one_time" as const,
      },
    ],
  };
  const unverified = await t.mutation(
    internal.fulfillment.acceptCheckout,
    checkout,
  );
  expect(
    await me.query(api.account.order, {
      orderId: unverified.storefrontOrderId,
    }),
  ).toBeNull();
  const linked = await t.mutation(internal.fulfillment.acceptCheckout, {
    ...checkout,
    clerkUserId: "me",
    verifiedEmail: "me@practice.example",
    squarePaymentId: "verified",
  });
  const stored = await t.run((ctx) => ctx.db.get(linked.storefrontOrderId));
  expect(stored?.clientId).toBe(clientId);
  expect(
    (await me.query(api.account.order, { orderId: linked.storefrontOrderId }))
      ?.invoice.staffIssued,
  ).toBe(false);
  const invoiceId = await t.run(async (ctx) => {
    const order = await ctx.db.get(linked.storefrontOrderId);
    if (!order?.fulfillmentOrderId) throw new Error("Missing fulfillment");
    return ctx.db.insert("customerInvoices", {
      orderId: order.fulfillmentOrderId,
      invoiceNumber: "INV-123",
      status: "draft",
      billToName: "Practice",
      shipToName: "Practice",
      shipToAddress1: "1 Main",
      shipToCity: "Austin",
      shipToState: "TX",
      shipToPostcode: "78701",
      shipToCountry: "US",
      lines: [],
      total: 12.85,
    });
  });
  expect(
    (await me.query(api.account.order, { orderId: linked.storefrontOrderId }))
      ?.invoice.number,
  ).toBe(stored?.orderNumber);
  await t.run((ctx) =>
    ctx.db.patch(invoiceId, { status: "issued", issuedAt: 123 }),
  );
  expect(
    (await me.query(api.account.order, { orderId: linked.storefrontOrderId }))
      ?.invoice,
  ).toEqual({ number: "INV-123", issuedAt: 123, staffIssued: true });
});

test("portal returns join_requested for domain-matched colleagues and surfaces declineReason for declined clients", async () => {
  const { t, me, clientId } = await setup();
  const actor = { userId: "user_staff", orgId: "org_admin" };

  // Declined practice exposes declineReason on portal.
  await t.withIdentity(STAFF).mutation(internal.clients.decideMembership, {
    actor,
    clientId,
    decision: "decline",
    reason: "Expired state license",
  });
  expect(await me.query(api.account.portal, {})).toMatchObject({
    kind: "client",
    client: {
      name: "Practice",
      membership: "declined",
      declineReason: "Expired state license",
    },
  });

  // Approving clears declineReason and allows domain-matched colleague to see join_requested.
  await t.withIdentity(STAFF).mutation(internal.clients.decideMembership, {
    actor,
    clientId,
    decision: "approve",
  });
  expect(await me.query(api.account.portal, {})).toMatchObject({
    kind: "client",
    client: {
      name: "Practice",
      membership: "approved",
      declineReason: null,
    },
  });

  const colleague = t.withIdentity(identity("colleague"));
  await colleague.mutation(api.commerce.ensureCustomer, {
    email: "colleague@practice.example",
    firstName: "Sam",
  });
  expect(await colleague.query(api.account.portal, {})).toEqual({
    kind: "no_client",
    email: "colleague@practice.example",
  });
  await colleague.mutation(api.members.requestToJoin, { clientId });
  expect(await colleague.query(api.account.portal, {})).toEqual({
    kind: "join_requested",
    email: "colleague@practice.example",
    practices: [{ clientId, name: "Practice", requestedAt: expect.any(Number) }],
  });

  // Unmatched email gets no_client.
  const outsider = t.withIdentity({
    subject: "outsider",
    email: "outsider@gmail.com",
    emailVerified: true,
  });
  await outsider.mutation(api.commerce.ensureCustomer, {
    email: "outsider@gmail.com",
  });
  expect(await outsider.query(api.account.portal, {})).toEqual({
    kind: "no_client",
    email: "outsider@gmail.com",
  });
});

const ADDRESS = {
  firstName: "A",
  lastName: "Buyer",
  address1: "1 Main",
  city: "Austin",
  state: "TX",
  postcode: "78701",
  country: "US",
};
const SIGNUP = {
  name: "Solo Practice",
  licenseNumber: "456",
  licenseState: "TX",
  phone: "5125550101",
  address: { address1: "2 Main", city: "Austin", state: "TX", postcode: "78701" },
  referral: { source: "search" as const },
};
const firstPage = (numItems = 20) => ({ paginationOpts: { numItems, cursor: null } });

function checkout(clerkUserId: string, squarePaymentId: string, sku = "GLV-NIT-300") {
  return {
    clerkUserId,
    email: `${clerkUserId}@practice.example`,
    verifiedEmail: `${clerkUserId}@practice.example`,
    squarePaymentId,
    environment: "sandbox" as const,
    total: 12.85,
    paymentStatus: "COMPLETED",
    billing: ADDRESS,
    shipping: ADDRESS,
    lineItems: [
      { sku, title: "Nitrile gloves", slug: "gloves", quantity: 1, unitPrice: 12.85, lineTotal: 12.85, purchaseType: "one_time" as const },
    ],
  };
}

type TestConvex = Awaited<ReturnType<typeof setup>>["t"];

async function customerOf(t: TestConvex, clerkUserId: string) {
  return t.run(async (ctx) => {
    const customer = await ctx.db
      .query("storefrontCustomers")
      .withIndex("by_clerk", (q) => q.eq("clerkUserId", clerkUserId))
      .first();
    if (customer) return customer;
    const storefrontId = (await ctx.db.query("storefronts").first())!._id;
    const id = await ctx.db.insert("storefrontCustomers", {
      storefrontId,
      clerkUserId,
      email: `${clerkUserId}@elsewhere.example`,
      ordersCount: 0,
      totalSpent: 0,
    });
    return (await ctx.db.get(id))!;
  });
}

async function insertOrder(
  t: TestConvex,
  order: {
    customer: string;
    clientId?: Id<"clients">;
    orderNumber: string;
    createdAt: number;
    status?: string;
    sku?: string;
    title?: string;
  },
) {
  const customer = await customerOf(t, order.customer);
  return t.run((ctx) =>
    ctx.db.insert("storefrontOrders", {
      storefrontId: customer.storefrontId,
      customerId: customer._id,
      ...(order.clientId ? { clientId: order.clientId } : {}),
      orderNumber: order.orderNumber,
      status: order.status ?? "completed",
      email: customer.email,
      total: 10,
      currency: "USD",
      billing: ADDRESS,
      shipping: ADDRESS,
      lineItems: [
        {
          sku: order.sku ?? "GLV-NIT-300",
          title: order.title ?? "Nitrile gloves",
          slug: "gloves",
          quantity: 1,
          unitPrice: 10,
          lineTotal: 10,
          purchaseType: "one_time",
        },
      ],
      createdAt: order.createdAt,
    }),
  );
}

async function allPages(
  shopper: { query: TestConvex["query"] },
  numItems: number,
  filter?: { search?: string; status?: string; from?: number; to?: number },
) {
  const seen: string[] = [];
  let cursor: string | null = null;
  for (let pages = 0; pages < 50; pages += 1) {
    const result: { page: Array<{ orderNumber: string }>; isDone: boolean; continueCursor: string } =
      await shopper.query(api.account.orders, { paginationOpts: { numItems, cursor }, filter });
    seen.push(...result.page.map((order) => order.orderNumber));
    if (result.isDone) return seen;
    cursor = result.continueCursor;
  }
  throw new Error("Order history never finished paging.");
}

test("orders paid before joining stay in history and merge with practice orders after joining", async () => {
  const { t } = await setup();
  const solo = t.withIdentity(identity("solo"));
  vi.setSystemTime(1_000);
  const early = await t.mutation(internal.fulfillment.acceptCheckout, checkout("solo", "pay_early"));
  expect(await solo.query(api.account.portal, {})).toMatchObject({ kind: "no_client" });
  expect((await solo.query(api.account.orders, firstPage())).page.map((order) => order._id)).toEqual([
    early.storefrontOrderId,
  ]);
  expect((await solo.query(api.account.order, { orderId: early.storefrontOrderId }))?.placedBy.isMe).toBe(true);

  vi.setSystemTime(2_000);
  const { clientId } = await solo.mutation(api.members.join, { signup: SIGNUP, savedSkuIds: [] });
  vi.setSystemTime(3_000);
  const later = await t.mutation(internal.fulfillment.acceptCheckout, checkout("solo", "pay_later"));
  expect(await t.run(async (ctx) => (await ctx.db.get(later.storefrontOrderId))?.clientId)).toBe(clientId);
  const colleague = await insertOrder(t, { customer: "colleague", clientId, orderNumber: "TEAM", createdAt: 2_500 });
  await insertOrder(t, { customer: "colleague", orderNumber: "COLLEAGUE-OWN", createdAt: 2_600 });
  await insertOrder(t, { customer: "stranger", orderNumber: "STRANGER", createdAt: 2_700 });

  const history = await solo.query(api.account.orders, firstPage());
  expect(history.page.map((order) => order._id)).toEqual([
    later.storefrontOrderId,
    colleague,
    early.storefrontOrderId,
  ]);
  expect(history.isDone).toBe(true);
  expect(history.page.map((order) => order.placedBy.isMe)).toEqual([true, false, true]);
  expect(await solo.query(api.account.order, { orderId: early.storefrontOrderId })).not.toBeNull();
  expect(await allPages(solo, 1)).toEqual(history.page.map((order) => order.orderNumber));
});

test("order history pages through personal and practice orders newest first without gaps or repeats", async () => {
  const { t, me, clientId } = await setup();
  const otherClient = await t.run((ctx) =>
    ctx.db.insert("clients", {
      slug: "former",
      name: "Former practice",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
    }),
  );
  const rows = [
    { customer: "me", orderNumber: "P-OWN", createdAt: 100 },
    { customer: "me", clientId, orderNumber: "P-BOTH-1", createdAt: 300 },
    { customer: "colleague", clientId, orderNumber: "T-1", createdAt: 200 },
    { customer: "colleague", clientId, orderNumber: "T-TIE-A", createdAt: 400 },
    { customer: "me", orderNumber: "P-TIE-B", createdAt: 400 },
    { customer: "me", clientId, orderNumber: "P-TIE-C", createdAt: 400 },
    { customer: "me", clientId: otherClient, orderNumber: "P-FORMER", createdAt: 250 },
    { customer: "colleague", clientId: otherClient, orderNumber: "X-FORMER", createdAt: 260 },
    { customer: "stranger", orderNumber: "X-STRANGER", createdAt: 350 },
    { customer: "colleague", orderNumber: "X-COLLEAGUE", createdAt: 450 },
  ];
  for (const row of rows) await insertOrder(t, row);
  const expected = ["P-TIE-C", "P-TIE-B", "T-TIE-A", "P-BOTH-1", "P-FORMER", "T-1", "P-OWN"];

  expect((await me.query(api.account.orders, firstPage())).page.map((order) => order.orderNumber)).toEqual(expected);
  for (const size of [1, 2, 3]) expect(await allPages(me, size)).toEqual(expected);
  expect((await me.query(api.account.orders, { paginationOpts: { numItems: 2, cursor: "not-a-cursor" } })).page.map(
    (order) => order.orderNumber,
  )).toEqual(expected.slice(0, 2));
  const firstTwo = await me.query(api.account.orders, firstPage(2));
  expect(firstTwo.isDone).toBe(false);
  const rest = await me.query(api.account.orders, { paginationOpts: { numItems: 10, cursor: firstTwo.continueCursor } });
  expect(rest.page.map((order) => order.orderNumber)).toEqual(expected.slice(2));
  expect(rest.isDone).toBe(true);

  for (const orderNumber of ["X-FORMER", "X-STRANGER", "X-COLLEAGUE"]) {
    const orderId = await t.run(async (ctx) =>
      (await ctx.db.query("storefrontOrders").collect()).find((order) => order.orderNumber === orderNumber)!._id,
    );
    expect(await me.query(api.account.order, { orderId })).toBeNull();
  }
});

test("order history search and filters cover order numbers, SKUs, status and dates without widening access", async () => {
  const { t, me, clientId } = await setup();
  await insertOrder(t, { customer: "me", orderNumber: "SQ-OWN1", createdAt: Date.UTC(2026, 0, 5), sku: "GLV-NIT-300" });
  await insertOrder(t, {
    customer: "colleague",
    clientId,
    orderNumber: "SQ-TEAM1",
    createdAt: Date.UTC(2026, 1, 10),
    status: "processing",
    sku: "GAU-4X4-200",
    title: "Sterile gauze pads",
  });
  await insertOrder(t, { customer: "me", clientId, orderNumber: "WC-1001", createdAt: Date.UTC(2026, 2, 15), status: "cancelled", sku: "glv-nit-300" });
  await insertOrder(t, { customer: "stranger", orderNumber: "SQ-STRANGER", createdAt: Date.UTC(2026, 1, 11), sku: "GAU-4X4-200" });
  await insertOrder(t, { customer: "colleague", orderNumber: "SQ-COLLEAGUE-OWN", createdAt: Date.UTC(2026, 1, 12), sku: "GLV-NIT-300" });

  expect(await allPages(me, 1, { search: "sq-" })).toEqual(["SQ-TEAM1", "SQ-OWN1"]);
  expect(await allPages(me, 1, { search: " Glv-Nit " })).toEqual(["WC-1001", "SQ-OWN1"]);
  expect(await allPages(me, 5, { search: "gauze" })).toEqual(["SQ-TEAM1"]);
  expect(await allPages(me, 5, { status: "processing" })).toEqual(["SQ-TEAM1"]);
  expect(await allPages(me, 5, { from: Date.UTC(2026, 1, 1), to: Date.UTC(2026, 2, 15) })).toEqual(["WC-1001", "SQ-TEAM1"]);
  expect(await allPages(me, 1, { from: Date.UTC(2026, 1, 1), to: Date.UTC(2026, 2, 15) - 1 })).toEqual(["SQ-TEAM1"]);
  expect(await allPages(me, 5, { search: "glv", status: "completed", to: Date.UTC(2026, 0, 31) })).toEqual(["SQ-OWN1"]);
  expect(await allPages(me, 5, { search: "stranger" })).toEqual([]);
  expect(await allPages(me, 5, { search: "nothing-matches" })).toEqual([]);
  expect(await allPages(me, 5, { from: Date.UTC(2026, 2, 1), to: Date.UTC(2026, 0, 1) })).toEqual([]);
});

test("a sparse search returns a short page with a cursor instead of reading all history at once", async () => {
  const { t, me } = await setup();
  const customer = await customerOf(t, "me");
  await t.run(async (ctx) => {
    for (let index = 0; index < ORDER_HISTORY_SCAN_LIMIT + 5; index += 1) {
      await ctx.db.insert("storefrontOrders", {
        storefrontId: customer.storefrontId,
        customerId: customer._id,
        orderNumber: index === ORDER_HISTORY_SCAN_LIMIT + 4 ? "NEEDLE" : `HAY-${index}`,
        status: "completed",
        email: customer.email,
        total: 1,
        currency: "USD",
        billing: ADDRESS,
        shipping: ADDRESS,
        lineItems: [],
        createdAt: 10_000 - index,
      });
    }
  });
  const first = await me.query(api.account.orders, { paginationOpts: { numItems: 10, cursor: null }, filter: { search: "needle" } });
  expect(first.page).toEqual([]);
  expect(first.isDone).toBe(false);
  const second = await me.query(api.account.orders, {
    paginationOpts: { numItems: 10, cursor: first.continueCursor },
    filter: { search: "needle" },
  });
  expect(second.page.map((order) => order.orderNumber)).toEqual(["NEEDLE"]);
  expect(second.isDone).toBe(true);
});
