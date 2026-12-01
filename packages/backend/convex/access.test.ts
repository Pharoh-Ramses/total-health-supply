import { convexTest, type TestConvex } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";

import { ACCESS } from "../access";
import { registered, STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const OTHER_ORG = { subject: "user_other", org_id: "org_other", org_slug: "convex-probe-other" };
const NO_ORG = { subject: "user_no_org" };
const firstPage = { paginationOpts: { numItems: 10, cursor: null } };

afterEach(() => {
  vi.unstubAllEnvs();
});

test("every public function is built by the access builder its registry entry names", async () => {
  const built = [...(await registered(modules))]
    .filter(([, fn]) => fn.isPublic)
    .map(([name, fn]) => [name, fn.access ?? "unguarded"] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  expect(Object.fromEntries(built)).toEqual(ACCESS);
});

async function seeded() {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  return t;
}

const staffReads = [
  ["fulfillment.ordersPage", (t: TestConvex<typeof schema>) => t.query(api.fulfillment.ordersPage, firstPage)],
  ["fulfillment.heldCheckoutsPage", (t: TestConvex<typeof schema>) => t.query(api.fulfillment.heldCheckoutsPage, firstPage)],
  ["wooOrders.page", (t: TestConvex<typeof schema>) => t.query(api.wooOrders.page, firstPage)],
  ["clients.directory", (t: TestConvex<typeof schema>) => t.query(api.clients.directory, {})],
  [
    "clients.detail",
    async (t: TestConvex<typeof schema>) =>
      t.query(api.clients.detail, { clientId: await t.run(async (ctx) => (await ctx.db.query("clients").first())!._id) }),
  ],
  ["qboStock.policy", (t: TestConvex<typeof schema>) => t.query(api.qboStock.policy, {})],
  ["salespeople.list", (t: TestConvex<typeof schema>) => t.query(api.salespeople.list, {})],
  ["storefronts.directory", (t: TestConvex<typeof schema>) => t.query(api.storefronts.directory, {})],
  [
    "storefronts.detail",
    async (t: TestConvex<typeof schema>) =>
      t.query(api.storefronts.detail, {
        storefrontId: await t.run(async (ctx) => (await ctx.db.query("storefronts").first())!._id),
      }),
  ],
  [
    "storefronts.catalogSelectionPage",
    async (t: TestConvex<typeof schema>) =>
      t.query(api.storefronts.catalogSelectionPage, {
        storefrontId: await t.run(async (ctx) => (await ctx.db.query("storefronts").first())!._id),
        ...firstPage,
      }),
  ],
  [
    "storefronts.productVariantsForSelection",
    async (t: TestConvex<typeof schema>) =>
      t.query(api.storefronts.productVariantsForSelection, {
        storefrontId: await t.run(async (ctx) => (await ctx.db.query("storefronts").first())!._id),
        productId: await t.run(async (ctx) => (await ctx.db.query("products").first())!._id),
      }),
  ],
  [
    "storefronts.pricingPage",
    async (t: TestConvex<typeof schema>) =>
      t.query(api.storefronts.pricingPage, {
        storefrontId: await t.run(async (ctx) => (await ctx.db.query("storefronts").first())!._id),
        ...firstPage,
      }),
  ],
  [
    "clientApi.connectionInfo",
    async (t: TestConvex<typeof schema>) =>
      t.query(api.clientApi.connectionInfo, {
        storefrontId: await t.run(async (ctx) => (await ctx.db.query("storefronts").first())!._id),
      }),
  ],
  ["formSubmissions.counts", (t: TestConvex<typeof schema>) => t.query(api.formSubmissions.counts, {})],
  ["formSubmissions.list", (t: TestConvex<typeof schema>) => t.query(api.formSubmissions.list, firstPage)],
  ["formSubmissions.detail", (t: TestConvex<typeof schema>) => t.query(api.formSubmissions.detail, { receiptId: "missing" })],
  ["formSubmissions.settings", (t: TestConvex<typeof schema>) => t.query(api.formSubmissions.settings, {})],
] as const;

test("staff reads refuse anonymous callers and members of another organization", async () => {
  const t = await seeded();
  for (const [name, read] of staffReads) {
    await expect(read(t), name).rejects.toThrow(/unauthenticated/);
    await expect(read(t.withIdentity(NO_ORG)), name).rejects.toThrow(/forbidden/);
    await expect(read(t.withIdentity(OTHER_ORG)), name).rejects.toThrow(/forbidden/);
    await expect(read(t.withIdentity(STAFF)), name).resolves.toBeDefined();
  }
});

test("staff access fails closed when the admin organization is not configured", async () => {
  const t = await seeded();
  vi.stubEnv("WMS_ADMIN_ORG_SLUG", "");
  await expect(t.withIdentity(STAFF).query(api.clients.directory, {})).rejects.toThrow(/forbidden/);
});

test("merchandising writes are staff writes", async () => {
  const t = await seeded();
  const promotion = await t.run(async (ctx) => (await ctx.db.query("promotions").first())!._id);
  const disable = { promotionId: promotion, enabled: false };
  await expect(t.mutation(api.promotions.setEnabled, disable)).rejects.toThrow(/unauthenticated/);
  await expect(t.withIdentity(OTHER_ORG).mutation(api.promotions.setEnabled, disable)).rejects.toThrow(/forbidden/);
  await t.withIdentity(STAFF).mutation(api.promotions.setEnabled, disable);
  expect((await t.run((ctx) => ctx.db.get(promotion)))?.enabled).toBe(false);
});

test("the storefront catalog answers anonymous callers", async () => {
  const t = await seeded();
  const page = await t.query(api.storefronts.catalogPage, { storefrontSlug: "ths", now: Date.now() });
  expect(page.products.length).toBeGreaterThan(0);
});

test("only staff read wholesale cost through the catalog", async () => {
  const t = await seeded();
  const args = { storefrontSlug: "ths", now: Date.now() };
  const open = await t.query(api.storefronts.catalogPage, args);
  expect(open.products.every((product) => product.wholesalePrice === null)).toBe(true);
  await expect(t.query(api.storefronts.catalogPage, { ...args, includeWholesale: true } as never)).rejects.toThrow();
  await expect(t.query(api.storefronts.manageCatalogPage, args)).rejects.toThrow(/unauthenticated/);
  await expect(t.withIdentity(OTHER_ORG).query(api.storefronts.manageCatalogPage, args)).rejects.toThrow(/forbidden/);
  const staff = await t.withIdentity(STAFF).query(api.storefronts.manageCatalogPage, args);
  expect(staff.products.some((product) => product.wholesalePrice !== null)).toBe(true);
});

test("no public storefront read returns wholesale cost", async () => {
  const t = await seeded();
  const base = { storefrontSlug: "ths", now: Date.now() };
  const page = await t.query(api.storefronts.catalogPage, base);
  const first = page.products[0];
  const query = first.title.split(" ")[0];
  const reads = {
    catalogPage: page,
    getListingBySlug: await t.query(api.storefronts.getListingBySlug, { ...base, slug: first.slug }),
    getListingsByIds: await t.query(api.storefronts.getListingsByIds, { ...base, skuIds: page.products.map((p) => p.skuId) }),
    search: await t.query(api.storefronts.search, { ...base, query, limit: 50 }),
    searchPage: await t.query(api.storefronts.searchPage, { ...base, query, cursor: null }),
    featured: await t.query(api.storefronts.featured, base),
  };
  expect(Object.values(reads).every((read) => JSON.stringify(read) !== "null")).toBe(true);
  expect(leaks(reads, "wholesalePrice")).toEqual([]);
});

function leaks(value: unknown, field: string, path = "$"): string[] {
  if (Array.isArray(value)) return value.flatMap((item, index) => leaks(item, field, `${path}[${index}]`));
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) =>
    key === field && item !== null ? [`${path}.${key}`] : leaks(item, field, `${path}.${key}`),
  );
}

test("no public or shopper read returns a product's cost", async () => {
  const t = await seeded();
  const actor = { userId: "user_staff", orgId: "org_admin" };
  const skus = await t.run((ctx) => ctx.db.query("skus").collect());
  for (const sku of skus) await t.mutation(internal.skus.setCost, { actor, skuId: sku._id, cost: 1 });
  const orderId = await orderFor(t, "user_ada", "pay_ada");
  const clientId = await t.run(async (ctx) => {
    const clientId = await ctx.db.insert("clients", {
      slug: "acme",
      name: "Acme",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      membership: { status: "approved", approvedAt: 1, basis: "staff" },
    });
    const customer = await ctx.db.query("storefrontCustomers").withIndex("by_email", (q) => q.eq("email", "user_ada@example.com")).unique();
    await ctx.db.patch(customer!._id, { clientId });
    return clientId;
  });
  for (const sku of skus) {
    await t.mutation(internal.clients.setPrice, { actor, clientId, skuId: sku._id, price: { kind: "staff", unitPrice: 2 } });
  }

  const base = { storefrontSlug: "ths", now: Date.now() };
  const page = await t.query(api.storefronts.catalogPage, base);
  const first = page.products[0];
  const query = first.title.split(" ")[0];
  const ada = t.withIdentity({ subject: "user_ada" });
  const reads = {
    catalogPage: page,
    getListingBySlug: await t.query(api.storefronts.getListingBySlug, { ...base, slug: first.slug }),
    getListingsByIds: await t.query(api.storefronts.getListingsByIds, { ...base, skuIds: page.products.map((p) => p.skuId) }),
    search: await t.query(api.storefronts.search, { ...base, query, limit: 50 }),
    searchPage: await t.query(api.storefronts.searchPage, { ...base, query, cursor: null }),
    featured: await t.query(api.storefronts.featured, base),
    getCustomer: await ada.query(api.commerce.getCustomer, {}),
    listOrders: await ada.query(api.account.orders, { paginationOpts: { numItems: 20, cursor: null } }),
    getOrder: await ada.query(api.account.order, { orderId }),
    negotiatedPrices: await ada.query(api.commerce.negotiatedPrices, {}),
  };
  expect(Object.values(reads).every((read) => JSON.stringify(read) !== "null")).toBe(true);
  expect(reads.negotiatedPrices?.prices.length).toBeGreaterThan(0);
  expect(leaks(reads, "cost")).toEqual([]);
});

async function orderFor(t: TestConvex<typeof schema>, clerkUserId: string, squarePaymentId: string): Promise<Id<"storefrontOrders">> {
  const address = { firstName: "Ada", lastName: "Buyer", address1: "1 Main St", city: "Irvine", state: "CA", postcode: "92618", country: "US" };
  const result = await t.mutation(internal.fulfillment.acceptCheckout, {
    clerkUserId,
    email: `${clerkUserId}@example.com`,
    squarePaymentId,
    paymentStatus: "COMPLETED",
    total: 12.85,
    environment: "sandbox",
    billing: address,
    shipping: address,
    lineItems: [{ sku: "GLV-NIT-300", title: "Gloves", slug: "gloves", quantity: 1, unitPrice: 12.85, lineTotal: 12.85, purchaseType: "one_time" }],
  });
  return result.storefrontOrderId;
}

test("a shopper reads only their own orders and customer record, and anonymous callers read none", async () => {
  const t = await seeded();
  const adaOrder = await orderFor(t, "user_ada", "pay_ada");
  await orderFor(t, "user_bob", "pay_bob");
  const ada = t.withIdentity({ subject: "user_ada" });
  const bob = t.withIdentity({ subject: "user_bob" });

  expect((await ada.query(api.account.orders, { paginationOpts: { numItems: 20, cursor: null } })).page.map((order) => order._id)).toEqual([adaOrder]);
  expect((await ada.query(api.account.order, { orderId: adaOrder }))?._id).toBe(adaOrder);
  expect(await bob.query(api.account.order, { orderId: adaOrder })).toBeNull();
  expect((await bob.query(api.account.orders, { paginationOpts: { numItems: 20, cursor: null } })).page.map((order) => order._id)).not.toContain(adaOrder);

  expect((await ada.query(api.commerce.listOrders, {})).map((order) => order._id)).toEqual([adaOrder]);
  expect((await ada.query(api.commerce.getOrder, { orderId: adaOrder }))?._id).toBe(adaOrder);
  expect(await bob.query(api.commerce.getOrder, { orderId: adaOrder })).toBeNull();
  await expect(t.query(api.commerce.listOrders, {})).rejects.toThrow(/unauthenticated/);
  await expect(t.query(api.commerce.getOrder, { orderId: adaOrder })).rejects.toThrow(/unauthenticated/);

  await expect(t.query(api.account.orders, { paginationOpts: { numItems: 20, cursor: null } })).rejects.toThrow(/unauthenticated/);
  await expect(t.query(api.account.order, { orderId: adaOrder })).rejects.toThrow(/unauthenticated/);
  await expect(t.query(api.commerce.getCustomer, {})).rejects.toThrow(/unauthenticated/);
  await expect(t.mutation(api.commerce.ensureCustomer, { email: "x@example.com" })).rejects.toThrow(/unauthenticated/);

  const carol = t.withIdentity({ subject: "user_carol" });
  await carol.mutation(api.commerce.ensureCustomer, { email: "Carol@Example.com" });
  expect((await carol.query(api.commerce.getCustomer, {}))?.clerkUserId).toBe("user_carol");
  expect(await bob.query(api.commerce.getCustomer, {})).toMatchObject({ clerkUserId: "user_bob" });
});
