import { convexTest, type TestConvex } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
type Tester = TestConvex<typeof schema>;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const actor = { userId: "user_staff", orgId: "org_admin" };

async function setup() {
  const base = convexTest(schema, modules);
  const t = base.withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  const storefrontId = await t.run(
    async (ctx) => (await ctx.db.query("storefronts").withIndex("by_slug", (q) => q.eq("slug", "ths")).unique())!._id,
  );
  return { base, t, storefrontId };
}

function client(t: Tester, name: string, membership: Doc<"clients">["membership"] | null = { status: "approved", approvedAt: 1, basis: "staff" }) {
  return t.run((ctx) =>
    ctx.db.insert("clients", {
      slug: name.toLowerCase().replace(/\W+/g, "-"),
      name,
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      ...(membership ? { membership } : {}),
    }),
  );
}

function customer(
  t: Tester,
  storefrontId: Id<"storefronts">,
  fields: { email: string; firstName?: string; company?: string; clerkUserId?: string; ordersCount?: number; totalSpent?: number; clientId?: Id<"clients"> },
) {
  const { company, ordersCount = 0, totalSpent = 0, ...rest } = fields;
  return t.run((ctx) =>
    ctx.db.insert("storefrontCustomers", {
      storefrontId,
      ordersCount,
      totalSpent,
      ...rest,
      ...(company ? { billing: { ...ADDRESS, company } } : {}),
    }),
  );
}

const ADDRESS = { firstName: "A", lastName: "B", address1: "1 Main St", city: "Austin", state: "TX", postcode: "78701", country: "US" };

function order(
  t: Tester,
  storefrontId: Id<"storefronts">,
  customerId: Id<"storefrontCustomers">,
  fields: { number: string; createdAt: number; clientId?: Id<"clients">; status?: string },
) {
  return t.run((ctx) =>
    ctx.db.insert("storefrontOrders", {
      storefrontId,
      customerId,
      orderNumber: fields.number,
      status: fields.status ?? "completed",
      email: "x@example.com",
      total: 30,
      currency: "USD",
      billing: ADDRESS,
      shipping: ADDRESS,
      lineItems: [
        { sku: "A", title: "A", slug: "a", quantity: 2, unitPrice: 10, lineTotal: 20, purchaseType: "one_time" },
        { sku: "B", title: "B", slug: "b", quantity: 1, unitPrice: 10, lineTotal: 10, purchaseType: "one_time" },
      ],
      createdAt: fields.createdAt,
      ...(fields.clientId ? { clientId: fields.clientId } : {}),
    }),
  );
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

const clientsOf = async (t: Tester, customerId: Id<"storefrontCustomers">) =>
  (await t.query(api.users.detail, { customerId }))!.clients.map(({ name, via }) => [name, via]);

test("a person belongs to every linked client, newest first, then their order-history client until staff remove it", async () => {
  const { t, storefrontId } = await setup();
  const acme = await client(t, "Acme");
  const bright = await client(t, "Bright");
  const ada = await customer(t, storefrontId, { email: "Ada@Acme.Example", clientId: acme });

  expect(await clientsOf(t, ada)).toEqual([["Acme", "order_history"]]);

  let now = 1_000;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => (now += 1_000));
  try {
    await t.mutation(internal.users.linkClient, { actor, customerId: ada, clientId: bright });
    expect(await clientsOf(t, ada)).toEqual([
      ["Bright", "staff"],
      ["Acme", "order_history"],
    ]);

    await t.mutation(internal.users.linkClient, { actor, customerId: ada, clientId: acme });
    expect(await clientsOf(t, ada)).toEqual([
      ["Acme", "staff"],
      ["Bright", "staff"],
    ]);

    await t.mutation(internal.users.unlinkClient, { actor, customerId: ada, clientId: acme });
    expect(await clientsOf(t, ada)).toEqual([["Bright", "staff"]]);
    expect((await t.query(api.clients.detail, { clientId: acme }))!.users).toEqual([]);
    expect(await refusal(() => t.mutation(internal.users.unlinkClient, { actor, customerId: ada, clientId: acme }))).toMatchObject({
      code: "not_found",
    });

    await t.mutation(internal.users.linkClient, { actor, customerId: ada, clientId: acme });
    expect(await clientsOf(t, ada)).toEqual([
      ["Acme", "staff"],
      ["Bright", "staff"],
    ]);
    expect((await t.query(api.clients.detail, { clientId: acme }))!.users).toEqual([
      expect.objectContaining({ customerId: ada, email: "ada@acme.example", link: expect.objectContaining({ via: "staff" }) }),
    ]);
  } finally {
    clock.mockRestore();
  }
});

test("linking refuses a staff email and a client without an approved membership", async () => {
  const { t, storefrontId } = await setup();
  const acme = await client(t, "Acme");
  const pending = await client(t, "Pending", { status: "pending", requestedAt: 1 });
  const staff = await customer(t, storefrontId, { email: "jo@totalhealth.supply" });
  const ada = await customer(t, storefrontId, { email: "ada@acme.example" });

  expect(await refusal(() => t.mutation(internal.users.linkClient, { actor, customerId: staff, clientId: acme }))).toMatchObject({
    code: "staff_email",
  });
  expect(await refusal(() => t.mutation(internal.users.linkClient, { actor, customerId: ada, clientId: pending }))).toMatchObject({
    code: "no_membership",
  });
  expect(await clientsOf(t, ada)).toEqual([]);
});

test("the shop prices a shopper at their newest linked client, then their order-history client", async () => {
  const { base, t, storefrontId } = await setup();
  const acme = await client(t, "Acme");
  const bright = await client(t, "Bright");
  const cove = await client(t, "Cove");
  const ada = await customer(t, storefrontId, { email: "ada@acme.example", clerkUserId: "user_ada", clientId: acme });
  const shopper = base.withIdentity({ subject: "user_ada", email: "ada@acme.example", emailVerified: true });
  const priced = async () => (await shopper.query(api.commerce.negotiatedPrices, {}))?.client.name ?? null;

  expect(await priced()).toBe("Acme");

  let now = 1_000;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => (now += 1_000));
  try {
    await t.mutation(internal.users.linkClient, { actor, customerId: ada, clientId: bright });
    await t.mutation(internal.users.linkClient, { actor, customerId: ada, clientId: cove });
    expect(await priced()).toBe("Cove");
    await t.mutation(internal.users.unlinkClient, { actor, customerId: ada, clientId: cove });
    expect(await priced()).toBe("Bright");
    await t.mutation(internal.users.unlinkClient, { actor, customerId: ada, clientId: bright });
    expect(await priced()).toBe("Acme");
    await t.mutation(internal.users.unlinkClient, { actor, customerId: ada, clientId: acme });
    expect(await priced()).toBeNull();
  } finally {
    clock.mockRestore();
  }
});

test("the directory counts every THS person, filters, searches all words across name, email, company, and clients, and pages by 50", async () => {
  const { t, storefrontId } = await setup();
  const dermfx = await client(t, "DermFx Austin");
  await customer(t, storefrontId, { email: "ada@dermfx.example", firstName: "Ada", clerkUserId: "user_ada", ordersCount: 3, totalSpent: 90, clientId: dermfx });
  await customer(t, storefrontId, { email: "bo@rume.example", firstName: "Bo", company: "Rume Health", ordersCount: 1, totalSpent: 400 });
  await customer(t, storefrontId, { email: "cy@gmail.com", firstName: "Cy", clerkUserId: "user_cy" });
  for (let n = 0; n < 60; n += 1) await customer(t, storefrontId, { email: `woo${String(n).padStart(2, "0")}@example.com` });
  const elsewhere = await t.run(async (ctx) => {
    const otherClient = await ctx.db.insert("clients", { slug: "x", name: "X", status: "active", listsOtc: true, listsProviderOnly: false, hideSupplierIdentity: false });
    return await ctx.db.insert("storefronts", { slug: "x", name: "X", clientId: otherClient, status: "active" });
  });
  await customer(t, elsewhere, { email: "not-ths@example.com" });

  const all = await t.query(api.users.directory, { show: "all", q: "", page: 1 });
  expect(all.counts).toEqual({ all: 63, signedIn: 2, buyers: 2, neverOrdered: 61 });
  expect(all.total).toBe(63);
  expect(all.page).toBe(1);
  expect(all.rows).toHaveLength(50);
  expect(all.rows.slice(0, 4).map((row) => row.email)).toEqual(["bo@rume.example", "ada@dermfx.example", "cy@gmail.com", "woo00@example.com"]);
  expect(all.rows[1]).toMatchObject({ name: "Ada", signedIn: true, ordersCount: 3, totalSpent: 90, clients: [{ _id: dermfx, name: "DermFx Austin" }] });
  expect(all.rows[0]).toMatchObject({ company: "Rume Health", clients: [], signedIn: false });

  const second = await t.query(api.users.directory, { show: "all", q: "", page: 2 });
  expect(second.rows.map((row) => row.email)).toEqual(Array.from({ length: 13 }, (_, n) => `woo${String(n + 47).padStart(2, "0")}@example.com`));
  expect((await t.query(api.users.directory, { show: "all", q: "", page: 9 })).page).toBe(2);
  expect((await t.query(api.users.directory, { show: "all", q: "", page: 0 })).page).toBe(1);

  const buyers = await t.query(api.users.directory, { show: "buyers", q: "", page: 1 });
  expect(buyers.rows.map((row) => row.email)).toEqual(["bo@rume.example", "ada@dermfx.example"]);
  expect(buyers.counts).toEqual(all.counts);
  expect((await t.query(api.users.directory, { show: "signed_in", q: "", page: 1 })).rows.map((row) => row.email)).toEqual([
    "ada@dermfx.example",
    "cy@gmail.com",
  ]);
  expect((await t.query(api.users.directory, { show: "never_ordered", q: "", page: 1 })).total).toBe(61);

  const search = async (q: string) => (await t.query(api.users.directory, { show: "all", q, page: 1 })).rows.map((row) => row.email);
  expect(await search("dermfx austin")).toEqual(["ada@dermfx.example"]);
  expect(await search("RUME health")).toEqual(["bo@rume.example"]);
  expect(await search("cy gmail")).toEqual(["cy@gmail.com"]);
  expect(await search("ada rume")).toEqual([]);
  const none = await t.query(api.users.directory, { show: "never_ordered", q: "rume", page: 4 });
  expect(none).toMatchObject({ total: 0, page: 1, rows: [] });
});

test("a person's page lists every order newest first, the clients they ordered for but are not a user of, and their pending requests", async () => {
  const { base, t, storefrontId } = await setup();
  const east = await client(t, "Rume East");
  const west = await client(t, "Rume West");
  const unapproved = await client(t, "Unapproved", null);
  const bo = await customer(t, storefrontId, { email: "bo@rume.example", firstName: "Bo", company: "Rume", ordersCount: 3, totalSpent: 90, clientId: east });
  await order(t, storefrontId, bo, { number: "101", createdAt: 1, clientId: west });
  await order(t, storefrontId, bo, { number: "102", createdAt: 3, clientId: east, status: "processing" });
  await order(t, storefrontId, bo, { number: "103", createdAt: 2, clientId: unapproved });
  await order(t, storefrontId, bo, { number: "104", createdAt: 4 });
  await t.run((ctx) => ctx.db.insert("clientUserLinks", { email: "bo@rume.example", clientId: west, status: { kind: "requested", at: 7 } }));

  const detail = (await t.query(api.users.detail, { customerId: bo }))!;
  expect(detail).toMatchObject({
    name: "Bo",
    email: "bo@rume.example",
    company: "Rume",
    signedIn: false,
    staff: false,
    canDelete: false,
    clients: [{ clientId: east, name: "Rume East", via: "order_history", at: null }],
    orderedFor: [{ _id: west, name: "Rume West" }],
    requests: [{ _id: west, name: "Rume West", requestedAt: 7 }],
  });
  expect(detail.orders.map((row) => [row.number, row.client?.name ?? null, row.units, row.status.value])).toEqual([
    ["104", null, 3, "completed"],
    ["102", "Rume East", 3, "processing"],
    ["103", "Unapproved", 3, "completed"],
    ["101", "Rume West", 3, "completed"],
  ]);
  expect(detail.linkable.map((row) => row.name)).not.toContain("Rume East");
  expect(detail.linkable.map((row) => row.name)).toContain("Rume West");
  expect(detail.linkable.map((row) => row.name)).not.toContain("Unapproved");

  await t.mutation(internal.clients.approveUser, { actor, clientId: west, email: "bo@rume.example" });
  const after = (await t.query(api.users.detail, { customerId: bo }))!;
  expect(after.clients.map((row) => row.name)).toEqual(["Rume West", "Rume East"]);
  expect(after.orderedFor).toEqual([]);
  expect(after.requests).toEqual([]);

  const other = await t.run(async (ctx) => {
    const clientId = await ctx.db.insert("clients", { slug: "y", name: "Y", status: "active", listsOtc: true, listsProviderOnly: false, hideSupplierIdentity: false });
    const storefront = await ctx.db.insert("storefronts", { slug: "y", name: "Y", clientId, status: "active" });
    return await ctx.db.insert("storefrontCustomers", { storefrontId: storefront, email: "y@example.com", ordersCount: 0, totalSpent: 0 });
  });
  expect(await t.query(api.users.detail, { customerId: other })).toBeNull();
  expect(await base.run((ctx) => ctx.db.get(other))).not.toBeNull();
});

test("delete refuses a person with any order or a staff email, and otherwise removes the person and every link for their email", async () => {
  const { t, storefrontId } = await setup();
  const acme = await client(t, "Acme");
  const buyer = await customer(t, storefrontId, { email: "buyer@acme.example", clientId: acme });
  await order(t, storefrontId, buyer, { number: "1", createdAt: 1, status: "cancelled" });
  const staff = await customer(t, storefrontId, { email: "jo@totalhealth.supply" });
  const cy = await customer(t, storefrontId, { email: "cy@acme.example", clerkUserId: "user_cy" });
  await t.mutation(internal.users.linkClient, { actor, customerId: cy, clientId: acme });
  await t.run((ctx) => ctx.db.insert("clientUserLinks", { email: "cy@acme.example", clientId: acme, status: { kind: "requested", at: 1 } }));

  expect((await t.query(api.users.detail, { customerId: buyer }))!.canDelete).toBe(false);
  expect(await refusal(() => t.mutation(internal.users.remove, { actor, customerId: buyer, clerkUserId: null }))).toMatchObject({ code: "has_orders" });
  expect((await t.query(api.users.detail, { customerId: staff }))!.canDelete).toBe(false);
  expect(await refusal(() => t.mutation(internal.users.remove, { actor, customerId: staff, clerkUserId: null }))).toMatchObject({ code: "staff_email" });
  expect(await refusal(() => t.mutation(internal.users.remove, { actor, customerId: cy, clerkUserId: "user_other" }))).toMatchObject({ code: "changed" });
  expect(await t.run((ctx) => ctx.db.get(cy))).not.toBeNull();

  expect((await t.query(api.users.detail, { customerId: cy }))!.canDelete).toBe(true);
  expect(await t.mutation(internal.users.remove, { actor, customerId: cy, clerkUserId: "user_cy" })).toEqual({ clerkUserId: "user_cy" });
  expect(await t.query(api.users.detail, { customerId: cy })).toBeNull();
  expect(await t.run((ctx) => ctx.db.query("clientUserLinks").withIndex("by_email", (q) => q.eq("email", "cy@acme.example")).collect())).toEqual([]);
  expect((await t.query(api.clients.detail, { clientId: acme }))!.users.map((user) => user.email)).toEqual(["buyer@acme.example"]);
  expect(await refusal(() => t.mutation(internal.users.remove, { actor, customerId: cy, clerkUserId: "user_cy" }))).toMatchObject({ code: "not_found" });
});
