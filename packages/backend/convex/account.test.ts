import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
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
