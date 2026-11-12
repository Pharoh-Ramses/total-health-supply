import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import schema from "./schema";
const modules = import.meta.glob("./**/!(*.*.*)*.*s");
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
