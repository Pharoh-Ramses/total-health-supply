import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-05T18:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const address = (state: string) => ({
  firstName: "Ada",
  lastName: "Buyer",
  company: "Bright Clinic",
  address1: "1 Main St",
  city: "Austin",
  state,
  postcode: "78701",
  country: "US",
});
const gloves = { sku: "GLV-NIT-300", title: "Nitrile exam gloves, 300/box", slug: "nitrile-exam-gloves-300", quantity: 2, unitPrice: 12.85, lineTotal: 25.7, purchaseType: "one_time" as const };
const lido = { sku: "LIDO-2-50", title: "Lidocaine 2% with epinephrine, 50mL", slug: "lidocaine-2-epinephrine-50ml", quantity: 1, unitPrice: 29, lineTotal: 29, purchaseType: "one_time" as const };

async function setup({ approvedFor }: { approvedFor: string | null }) {
  const t = convexTest(schema, modules);
  await t.withIdentity(STAFF).mutation(internal.seed.demo, {});
  const buyer = t.withIdentity({ subject: "buyer", email: "buyer@practice.example", emailVerified: true });
  const { clientId } = await buyer.mutation(api.members.join, {
    signup: {
      name: "Bright Clinic",
      licenseNumber: "123",
      licenseState: "TX",
      phone: "5125550100",
      address: { address1: "1 Main St", city: "Austin", state: "TX", postcode: "78701" },
      referral: { source: "search" },
    },
    savedSkuIds: [],
  });
  await t.run((ctx) =>
    ctx.db.patch(clientId, {
      membership: { status: "approved", approvedAt: 1, basis: "staff" },
      licenses: approvedFor
        ? [{ state: approvedFor, number: "D-1", practitioner: "Dr. Ada", review: { status: "verified", at: 1, by: "user_staff", expiresOn: "2027-06-30" } }]
        : [],
    }),
  );
  return { t, buyer, clientId };
}

const order = (lineItems: Array<typeof gloves | typeof lido>, state = "TX", attemptKey = "attempt-1") => ({
  clerkUserId: "buyer",
  verifiedEmail: "buyer@practice.example",
  email: "buyer@practice.example",
  firstName: "Ada",
  lastName: "Buyer",
  attemptKey,
  billing: address(state),
  shipping: address(state),
  lineItems,
});

async function invoiceOrders(t: Awaited<ReturnType<typeof setup>>["t"]) {
  return await t.run(async (ctx) => {
    const orders = (await ctx.db.query("storefrontOrders").collect()).filter((row) => row.checkoutAttempt !== undefined);
    return await Promise.all(
      orders.map(async (row) => {
        const fulfillmentId = row.fulfillmentOrderId as Id<"fulfillmentOrders">;
        return {
          order: row,
          fulfillment: await ctx.db.get(fulfillmentId),
          lines: await ctx.db.query("fulfillmentLines").withIndex("by_order", (q) => q.eq("orderId", fulfillmentId)).collect(),
          invoices: await ctx.db.query("customerInvoices").withIndex("by_order", (q) => q.eq("orderId", fulfillmentId)).collect(),
        };
      }),
    );
  });
}

test("checkout reads the plan for the ship-to state the shopper picks", async () => {
  const { t, buyer } = await setup({ approvedFor: "TX" });
  const skuIds = await t.run(async (ctx) =>
    Promise.all(["GLV-NIT-300", "LIDO-2-50"].map(async (sku) => (await ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", sku)).unique())!._id)),
  );
  expect(await buyer.query(api.commerce.checkoutPlan, { skuIds, shipToState: "TX" })).toEqual({
    plan: { kind: "pay", method: "invoice", removed: [] },
    approvedStates: ["TX"],
    terms: null,
  });
  expect(await buyer.query(api.commerce.checkoutPlan, { skuIds, shipToState: "OK" })).toEqual({
    plan: { kind: "pay", method: "card", removed: [{ skuId: skuIds[1], reason: "other_state" }] },
    approvedStates: ["TX"],
    terms: null,
  });
});

test("an approved Rx cart becomes one unpaid order with an issued invoice, and a repeat submit returns it", async () => {
  const { t, buyer } = await setup({ approvedFor: "TX" });
  const placed = await t.mutation(internal.fulfillment.placeInvoiceOrder, order([gloves, lido]));
  expect(placed).toMatchObject({ orderNumber: expect.stringMatching(/^BT-[0-9A-F]{8}$/), invoiceNumber: expect.stringMatching(/^INV-/), total: 54.7 });
  expect(await t.mutation(internal.fulfillment.placeInvoiceOrder, order([gloves, lido]))).toEqual(placed);

  const [only, ...extra] = await invoiceOrders(t);
  expect(extra).toEqual([]);
  expect(only.order).toMatchObject({ status: "pending", total: 54.7, paymentMethodTitle: "Invoice, bank transfer", queue: "accepted" });
  expect(only.fulfillment).toMatchObject({ paymentStatus: "unpaid", externalOrderId: placed.orderNumber, shipToState: "TX" });
  expect(only.lines.map((line) => [line.quantity, line.shipQty])).toEqual([
    [2, 2],
    [1, 1],
  ]);
  expect(only.invoices).toMatchObject([{ status: "issued", invoiceNumber: placed.invoiceNumber, total: 54.7, billToName: "Bright Clinic" }]);

  const detail = await buyer.query(api.account.order, { orderId: placed.storefrontOrderId });
  expect(detail).toMatchObject({ paid: false, status: "pending", bankTransfer: { instructions: null }, invoice: { number: placed.invoiceNumber } });

  await t.mutation(internal.fulfillment.confirmPayment, { actor, orderId: only.order.fulfillmentOrderId!, note: "bank transfer test" });
  expect(await buyer.query(api.account.order, { orderId: placed.storefrontOrderId })).toMatchObject({ paid: true, status: "processing" });
});

test("an invoice order is refused for a card plan or a plan with removed lines, and creates nothing", async () => {
  const { t } = await setup({ approvedFor: "TX" });
  await expect(t.mutation(internal.fulfillment.placeInvoiceOrder, order([gloves]))).rejects.toThrow(/not_invoice/);
  await expect(t.mutation(internal.fulfillment.placeInvoiceOrder, order([gloves, lido], "OK"))).rejects.toThrow(/not_invoice/);
  await t.run(async (ctx) => {
    const general = (await ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", "GLV-NIT-300")).unique())!;
    await ctx.db.patch(general._id, { distributionClass: "unclassified" });
  });
  await expect(t.mutation(internal.fulfillment.placeInvoiceOrder, order([gloves, lido]))).rejects.toThrow(/lines_removed/);
  expect(await invoiceOrders(t)).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query("customerInvoices").collect())).toEqual([]);
});

test("a client without Rx approval cannot place an invoice order", async () => {
  const { t } = await setup({ approvedFor: null });
  await expect(t.mutation(internal.fulfillment.placeInvoiceOrder, order([lido]))).rejects.toThrow(/not_invoice/);
});

test("another user cannot reuse someone else's checkout attempt key", async () => {
  const { t } = await setup({ approvedFor: "TX" });
  const placed = await t.mutation(internal.fulfillment.placeInvoiceOrder, order([gloves, lido], "TX", "attempt-shared"));
  await expect(
    t.mutation(internal.fulfillment.placeInvoiceOrder, {
      ...order([gloves, lido], "TX", "attempt-shared"),
      clerkUserId: "other-buyer",
      verifiedEmail: "other@practice.example",
      email: "other@practice.example",
    }),
  ).rejects.toThrow(/attempt_taken/);
  const rows = await invoiceOrders(t);
  expect(rows).toHaveLength(1);
  expect(rows[0].order.orderNumber).toBe(placed.orderNumber);
  expect(rows[0].order.clerkUserId).toBe("buyer");
});

const cardOrder = (lineItems: Array<typeof gloves | typeof lido>, squarePaymentId = "sq-payment-1") => ({
  clerkUserId: "buyer",
  verifiedEmail: "buyer@practice.example",
  email: "buyer@practice.example",
  firstName: "Ada",
  lastName: "Buyer",
  billing: address("TX"),
  shipping: address("TX"),
  squarePaymentId,
  paymentStatus: "COMPLETED",
  total: lineItems.reduce((sum, line) => sum + line.lineTotal, 0),
  environment: "sandbox" as const,
  lineItems,
});

async function skuIdsByCode(t: Awaited<ReturnType<typeof setup>>["t"]) {
  return await t.run(async (ctx) => {
    const id = async (sku: string) => (await ctx.db.query("skus").withIndex("by_sku", (q) => q.eq("sku", sku)).unique())!._id;
    return { gloves: await id(gloves.sku), lido: await id(lido.sku) };
  });
}

async function eligibilityOf(t: Awaited<ReturnType<typeof setup>>["t"], storefrontOrderId: Id<"storefrontOrders">) {
  const stored = await t.run((ctx) => ctx.db.get(storefrontOrderId));
  const detail = await t.withIdentity(STAFF).query(api.fulfillment.orderDetail, { orderId: stored!.fulfillmentOrderId! });
  return detail!.eligibility;
}

test("an invoice order keeps the license its Rx line relied on, and later license and SKU class edits leave that record as it was", async () => {
  const { t, clientId } = await setup({ approvedFor: "TX" });
  const ids = await skuIdsByCode(t);
  const placed = await t.mutation(internal.fulfillment.placeInvoiceOrder, order([gloves, lido]));
  const recorded = {
    decidedAt: Date.parse("2026-12-05T18:00:00Z"),
    method: "invoice",
    shipToState: "TX",
    lines: [
      { skuId: ids.gloves, sku: gloves.sku, class: "otc" },
      { skuId: ids.lido, sku: lido.sku, class: "provider_only" },
    ],
    license: { state: "TX", number: "D-1", practitioner: "Dr. Ada", review: { status: "verified", at: 1, by: "user_staff", expiresOn: "2027-06-30" } },
  };
  expect(await eligibilityOf(t, placed.storefrontOrderId)).toEqual(recorded);

  vi.setSystemTime(new Date("2026-12-07T18:00:00Z"));
  await t.mutation(internal.clients.verifyLicense, { actor, clientId, state: "TX", number: "D-2", expiresOn: "2028-01-31", reviewedAt: 1 });
  const renewed = await t.run((ctx) => ctx.db.get(clientId));
  expect(renewed?.licenses?.[0]).toMatchObject({ number: "D-2", review: { status: "verified", expiresOn: "2028-01-31" } });
  await t.run((ctx) => ctx.db.patch(ids.lido, { distributionClass: "restricted" }));
  expect(await eligibilityOf(t, placed.storefrontOrderId)).toEqual(recorded);
});

test("a general-only card order records card and its ship-to state, and no license even when the client holds one", async () => {
  const { t } = await setup({ approvedFor: "TX" });
  const ids = await skuIdsByCode(t);
  const paid = await t.mutation(internal.fulfillment.acceptCheckout, cardOrder([gloves]));
  const record = await eligibilityOf(t, paid.storefrontOrderId);
  expect(record).toEqual({
    decidedAt: Date.parse("2026-12-05T18:00:00Z"),
    method: "card",
    shipToState: "TX",
    lines: [{ skuId: ids.gloves, sku: gloves.sku, class: "otc" }],
  });
  expect(record).not.toHaveProperty("license");
});

test("a paid card line that matches no SKU is recorded unclassified, and an order from before records were kept has none", async () => {
  const { t } = await setup({ approvedFor: null });
  const unknown = { ...gloves, sku: "NO-SUCH-SKU" };
  const held = await t.mutation(internal.fulfillment.acceptCheckout, cardOrder([unknown], "sq-payment-held"));
  expect(held.fulfillment).toEqual({ kind: "held", reason: "unknown_sku" });
  expect((await t.run((ctx) => ctx.db.get(held.storefrontOrderId)))?.eligibility?.lines).toEqual([{ sku: "NO-SUCH-SKU", class: "unclassified" }]);

  const paid = await t.mutation(internal.fulfillment.acceptCheckout, cardOrder([gloves]));
  await t.run((ctx) => ctx.db.patch(paid.storefrontOrderId, { eligibility: undefined }));
  expect(await eligibilityOf(t, paid.storefrontOrderId)).toBeNull();
});
