import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { api, internal } from "./_generated/api";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const actor = { userId: "user_staff", orgId: "org_admin" };
const shipTo = {
  shipToName: "Ada Lovelace",
  shipToAddress1: "1 Market St",
  shipToCity: "San Francisco",
  shipToState: "CA",
  shipToPostcode: "94105",
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function order(items: Array<{ sku: string; quantity: number; sellUnitPrice?: number }>) {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.mutation(internal.seed.demo, {});
  const created = await t.mutation(internal.fulfillment.createManual, { actor, storefrontSlug: "northside", externalOrderId: "NS-INV", ...shipTo, items });
  return { t, orderId: created.orderId };
}

test("a draft invoice is a snapshot, and issuing it is final", async () => {
  const { t, orderId } = await order([{ sku: "GLV-NIT-300", quantity: 3, sellUnitPrice: 12.5 }]);
  const draftId = await t.mutation(internal.invoices.createDraft, { actor, orderId });
  await t.run(async (ctx) => ctx.db.patch(orderId, { shipToName: "Grace Hopper" }));
  expect(await t.mutation(internal.invoices.createDraft, { actor, orderId })).toBe(draftId);
  const draft = await t.query(api.invoices.getByOrder, { orderId });
  expect(draft).toMatchObject({
    _id: draftId,
    status: "draft",
    billToName: "Ada Lovelace",
    shipToName: "Ada Lovelace",
    total: 37.5,
    lines: [{ sku: "GLV-NIT-300", title: "Nitrile exam gloves, 300/box", quantity: 3, unitPrice: 12.5, lineTotal: 37.5 }],
  });
  expect(draft?.invoiceNumber).toBeUndefined();

  const issuedId = await t.mutation(internal.invoices.issue, { actor, orderId });
  expect(issuedId).toBe(draftId);
  const issued = await t.query(api.invoices.getByOrder, { orderId });
  expect(issued?.invoiceNumber).toMatch(/^INV-.{6}$/);
  expect(await t.mutation(internal.invoices.issue, { actor, orderId })).toBe(issuedId);
  expect(await t.mutation(internal.invoices.createDraft, { actor, orderId })).toBe(issuedId);
  expect(await t.query(api.invoices.getByOrder, { orderId })).toMatchObject({ _id: issuedId, invoiceNumber: issued?.invoiceNumber, shipToName: "Ada Lovelace" });
});

test("an invoice line without a sell price uses the wholesale price and the ordered quantity", async () => {
  const { t, orderId } = await order([{ sku: "GAU-4X4-100", quantity: 2 }]);
  await t.mutation(internal.invoices.createDraft, { actor, orderId });
  const invoice = await t.query(api.invoices.getByOrder, { orderId });
  expect(invoice?.lines[0]).toMatchObject({ sku: "GAU-4X4-100", quantity: 2, unitPrice: 3.4, lineTotal: 6.8 });
});
