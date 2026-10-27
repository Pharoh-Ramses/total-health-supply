import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";

import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

// submit schedules ShipStation push on a timer. Keep that job queued so
// convex-test does not write it after the test transaction has ended.
afterEach(() => {
  vi.useRealTimers();
});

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

async function stockSnapshot(t: {
  query: typeof convexTest extends never ? never : any;
  run: (fn: (ctx: any) => Promise<number>) => Promise<number>;
}) {
  const level = await t.query(api.inventory.availabilityForSku, { sku: "GLV-NIT-300" });
  const sku = await t.query(api.skus.getBySku, { sku: "GLV-NIT-300" });
  const movements = await t.run(async (ctx) => {
    return (await ctx.db.query("inventoryMovements").collect()).length;
  });
  return {
    onHand: level?.onHand,
    reserved: level?.reserved,
    qbOnHand: sku?.qbOnHand,
    movements,
  };
}

test("mark paid sets paymentStatus and a second call stays paid", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-PAY",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 2 }],
  });

  const before = await stockSnapshot(t);
  expect(before).toMatchObject({ onHand: 420, reserved: 2, qbOnHand: 418 });

  await t.mutation(api.payments.markPaid, { orderId });
  await t.mutation(api.payments.markPaid, { orderId });

  const order = await t.query(api.fulfillment.get, { orderId });
  expect(order).toMatchObject({
    status: "reserved",
    channel: "manual",
    paymentStatus: "paid",
  });
  expect(await stockSnapshot(t)).toEqual(before);

  await t.run(async (ctx) => {
    await ctx.db.delete(orderId);
  });
  await expect(t.mutation(api.payments.markPaid, { orderId })).rejects.toThrow(
    /not found/i,
  );
});

test("procurement moves open to ordered to received without changing stock", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  await setQbOnHand(t, "GLV-NIT-300", 0);

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-BUY",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 4 }],
  });

  const order = await t.query(api.fulfillment.get, { orderId });
  const taskId = order?.procurementTasks[0]?._id;
  if (!taskId) throw new Error("Procurement task missing.");

  const before = await stockSnapshot(t);
  expect(before).toMatchObject({ onHand: 420, reserved: 0, qbOnHand: 0 });

  await expect(t.mutation(api.procurement.markReceived, { taskId })).rejects.toThrow(
    /ordered/i,
  );

  await t.mutation(api.procurement.saveNote, { taskId, note: "  PO-441  " });
  await t.mutation(api.procurement.markOrdered, { taskId });
  await t.mutation(api.procurement.markOrdered, { taskId });

  const ordered = await t.query(api.procurement.list, { status: "ordered" });
  expect(ordered).toMatchObject([
    {
      _id: taskId,
      sku: "GLV-NIT-300",
      quantity: 4,
      status: "ordered",
      note: "PO-441",
      externalOrderId: "NS-BUY",
      orderStatus: "received",
    },
  ]);
  expect(
    (await t.query(api.procurement.list, { status: "open" })).some(
      (row) => row._id === taskId,
    ),
  ).toBe(false);
  expect(await stockSnapshot(t)).toEqual(before);

  await t.mutation(api.procurement.markReceived, { taskId });
  await t.mutation(api.procurement.markReceived, { taskId });

  const received = await t.query(api.procurement.list, { status: "received" });
  expect(received).toMatchObject([
    { _id: taskId, status: "received", note: "PO-441", quantity: 4 },
  ]);
  expect(
    (await t.query(api.procurement.list, { status: "ordered" })).some(
      (row) => row._id === taskId,
    ),
  ).toBe(false);
  expect(await stockSnapshot(t)).toEqual(before);

  await expect(t.mutation(api.procurement.markOrdered, { taskId })).rejects.toThrow(
    /open/i,
  );
});

test("cancelled procurement tasks stay cancelled", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  await setQbOnHand(t, "GLV-NIT-300", 0);

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-BUY-CANCEL",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 1 }],
  });
  const order = await t.query(api.fulfillment.get, { orderId });
  const taskId = order?.procurementTasks[0]?._id;
  if (!taskId) throw new Error("Procurement task missing.");

  await t.mutation(api.fulfillment.cancel, { orderId });
  await expect(t.mutation(api.procurement.markOrdered, { taskId })).rejects.toThrow(
    /open/i,
  );
  await expect(t.mutation(api.procurement.markReceived, { taskId })).rejects.toThrow(
    /ordered/i,
  );

  const cancelled = await t.query(api.fulfillment.get, { orderId });
  expect(cancelled?.procurementTasks).toMatchObject([{ _id: taskId, status: "cancelled" }]);
});

test("draft invoice is snapshotted, then issue is immutable", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  await setQbOnHand(t, "GLV-NIT-300", 1);

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-INV",
    ...shipTo,
    items: [{ sku: "GLV-NIT-300", quantity: 3, sellUnitPrice: 12.5 }],
  });

  const placed = await t.query(api.fulfillment.get, { orderId });
  expect(placed?.lines[0]).toMatchObject({ quantity: 3, shipQty: 1, procureQty: 2 });

  const draftId = await t.mutation(api.invoices.createDraft, { orderId });
  await t.run(async (ctx) => {
    await ctx.db.patch(orderId, { shipToName: "Grace Hopper" });
  });
  expect(await t.mutation(api.invoices.createDraft, { orderId })).toBe(draftId);

  const draft = await t.query(api.invoices.getByOrder, { orderId });
  expect(draft).toMatchObject({
    _id: draftId,
    status: "draft",
    billToName: "Ada Lovelace",
    billToAddress1: "1 Market St",
    billToCity: "San Francisco",
    billToState: "CA",
    billToPostcode: "94105",
    billToCountry: "US",
    shipToName: "Ada Lovelace",
    shipToAddress1: "1 Market St",
    shipToCity: "San Francisco",
    shipToState: "CA",
    shipToPostcode: "94105",
    shipToCountry: "US",
    total: 37.5,
    lines: [
      {
        sku: "GLV-NIT-300",
        title: "Nitrile exam gloves, 300/box",
        quantity: 3,
        unitPrice: 12.5,
        lineTotal: 37.5,
      },
    ],
  });
  expect(draft?.invoiceNumber).toBeUndefined();
  expect(draft?.issuedAt).toBeUndefined();

  const invoiceCount = await t.run(async (ctx) => {
    return (await ctx.db.query("customerInvoices").collect()).length;
  });
  expect(invoiceCount).toBe(1);

  const issuedId = await t.mutation(api.invoices.issue, { orderId });
  expect(issuedId).toBe(draftId);
  const issued = await t.query(api.invoices.getByOrder, { orderId });
  expect(issued?.status).toBe("issued");
  expect(issued?.invoiceNumber?.startsWith("INV-")).toBe(true);
  expect(issued?.invoiceNumber?.length).toBe(10);
  expect(typeof issued?.issuedAt).toBe("number");
  const invoiceNumber = issued?.invoiceNumber;
  const issuedAt = issued?.issuedAt;

  expect(await t.mutation(api.invoices.issue, { orderId })).toBe(issuedId);
  await t.run(async (ctx) => {
    await ctx.db.insert("customerInvoices", {
      orderId,
      status: "draft",
      billToName: "Other",
      shipToName: "Other",
      shipToAddress1: "9 Other St",
      shipToCity: "Austin",
      shipToState: "TX",
      shipToPostcode: "78701",
      shipToCountry: "US",
      lines: [{ sku: "X", title: "X", quantity: 1, unitPrice: 1, lineTotal: 1 }],
      total: 1,
    });
  });
  expect(await t.mutation(api.invoices.createDraft, { orderId })).toBe(issuedId);

  const visible = await t.query(api.invoices.getByOrder, { orderId });
  expect(visible).toMatchObject({
    _id: issuedId,
    status: "issued",
    invoiceNumber,
    issuedAt,
    shipToName: "Ada Lovelace",
    total: 37.5,
    lines: draft?.lines,
  });
});

test("invoice unit price falls back to wholesale and uses ordered quantity", async () => {
  vi.useFakeTimers();
  const t = convexTest(schema, modules);
  await t.mutation(api.seed.demo, {});
  await setQbOnHand(t, "GAU-4X4-100", 0);

  const orderId = await t.mutation(api.fulfillment.submit, {
    storefrontSlug: "northside",
    externalOrderId: "NS-WHOLESALE-INV",
    ...shipTo,
    items: [{ sku: "GAU-4X4-100", quantity: 2 }],
  });

  await t.mutation(api.invoices.createDraft, { orderId });
  const invoice = await t.query(api.invoices.getByOrder, { orderId });
  expect(invoice?.lines[0]).toMatchObject({
    sku: "GAU-4X4-100",
    quantity: 2,
    unitPrice: 3.4,
    lineTotal: 6.8,
  });
  expect(invoice?.total).toBe(6.8);
  expect(invoice?.status).toBe("draft");
});
