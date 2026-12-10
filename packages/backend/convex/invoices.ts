import { v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internalMutation } from "./_generated/server";
import { staffQuery } from "./lib/access";
import { actorV } from "./lib/command";
import type { OrderPaymentTerms } from "./lib/terms";

const INVOICE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function roundCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function shortSuffix(): string {
  let suffix = "";
  for (let index = 0; index < 6; index += 1) {
    suffix += INVOICE_ALPHABET[Math.floor(Math.random() * INVOICE_ALPHABET.length)];
  }
  return suffix;
}

async function invoicesForOrder(
  ctx: QueryCtx | MutationCtx,
  orderId: Id<"fulfillmentOrders">,
): Promise<Doc<"customerInvoices">[]> {
  return await ctx.db
    .query("customerInvoices")
    .withIndex("by_order", (q) => q.eq("orderId", orderId))
    .collect();
}

async function allocateInvoiceNumber(ctx: MutationCtx): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const invoiceNumber = `INV-${shortSuffix()}`;
    const taken = await ctx.db
      .query("customerInvoices")
      .withIndex("by_invoice_number", (q) => q.eq("invoiceNumber", invoiceNumber))
      .take(1);
    if (taken.length === 0) return invoiceNumber;
  }
  throw new Error("Could not allocate an invoice number.");
}

export const getByOrder = staffQuery({
  args: { orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    const existing = await invoicesForOrder(ctx, args.orderId);
    return (
      existing.find((row) => row.status === "issued") ??
      existing.find((row) => row.status === "draft") ??
      null
    );
  },
});

type BillTo = Pick<
  Doc<"customerInvoices">,
  "billToName" | "billToAddress1" | "billToAddress2" | "billToCity" | "billToState" | "billToPostcode" | "billToCountry"
>;

/** A draft that snapshots the order's lines and prices. Bills the ship-to unless `billTo` is given. */
async function draftInvoice(
  ctx: MutationCtx,
  orderId: Id<"fulfillmentOrders">,
  billTo?: BillTo,
  terms?: OrderPaymentTerms,
): Promise<Id<"customerInvoices">> {
  const existing = await invoicesForOrder(ctx, orderId);
  const issued = existing.find((row) => row.status === "issued");
  if (issued) return issued._id;
  const draft = existing.find((row) => row.status === "draft");
  if (draft) return draft._id;

  const order = await ctx.db.get(orderId);
  if (!order) throw new Error("Order not found.");

  const lines = await ctx.db
    .query("fulfillmentLines")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();

  const invoiceLines = [];
  for (const line of lines) {
    const sku = await ctx.db.get(line.skuId);
    const unitPrice = line.sellUnitPrice ?? line.wholesaleUnitPrice;
    const lineTotal = roundCents(unitPrice * line.quantity);
    invoiceLines.push({
      sku: sku?.sku ?? "unknown",
      title: sku?.title ?? "Unknown SKU",
      quantity: line.quantity,
      unitPrice,
      lineTotal,
    });
  }
  const total = roundCents(invoiceLines.reduce((sum, line) => sum + line.lineTotal, 0));
  const resolvedTerms = terms ?? order.paymentTerms;

  return await ctx.db.insert("customerInvoices", {
    orderId: order._id,
    status: "draft",
    ...(billTo ?? {
      billToName: order.shipToName,
      billToAddress1: order.shipToAddress1,
      billToCity: order.shipToCity,
      billToState: order.shipToState,
      billToPostcode: order.shipToPostcode,
      billToCountry: order.shipToCountry,
      ...(order.shipToAddress2 ? { billToAddress2: order.shipToAddress2 } : {}),
    }),
    shipToName: order.shipToName,
    shipToAddress1: order.shipToAddress1,
    shipToCity: order.shipToCity,
    shipToState: order.shipToState,
    shipToPostcode: order.shipToPostcode,
    shipToCountry: order.shipToCountry,
    ...(order.shipToAddress2 ? { shipToAddress2: order.shipToAddress2 } : {}),
    lines: invoiceLines,
    total,
    ...(resolvedTerms
      ? {
          dueDay: resolvedTerms.dueDay,
          dueAt: resolvedTerms.dueAt,
          paymentTerms: {
            kind: resolvedTerms.kind,
            netDays: resolvedTerms.netDays,
            dueDay: resolvedTerms.dueDay,
          },
        }
      : {}),
  });
}

async function issueDraft(ctx: MutationCtx, orderId: Id<"fulfillmentOrders">): Promise<Id<"customerInvoices">> {
  const existing = await invoicesForOrder(ctx, orderId);
  const issued = existing.find((row) => row.status === "issued");
  if (issued) return issued._id;
  const draft = existing.find((row) => row.status === "draft");
  if (!draft) throw new Error("Create a draft invoice first.");

  const invoiceNumber = await allocateInvoiceNumber(ctx);
  await ctx.db.patch(draft._id, {
    status: "issued",
    invoiceNumber,
    issuedAt: Date.now(),
  });
  return draft._id;
}

/** Drafts and issues the order's invoice in the caller's transaction. Returns the issued invoice. */
export async function issueInvoice(
  ctx: MutationCtx,
  orderId: Id<"fulfillmentOrders">,
  billTo: BillTo,
  terms?: OrderPaymentTerms,
): Promise<Doc<"customerInvoices"> & { invoiceNumber: string }> {
  await draftInvoice(ctx, orderId, billTo, terms);
  const invoice = await ctx.db.get(await issueDraft(ctx, orderId));
  if (!invoice?.invoiceNumber) throw new Error("Invoice was not issued.");
  return { ...invoice, invoiceNumber: invoice.invoiceNumber };
}

export const createDraft = internalMutation({
  args: { actor: actorV, orderId: v.id("fulfillmentOrders") },
  handler: (ctx, args) => draftInvoice(ctx, args.orderId),
});

export const issue = internalMutation({
  args: { actor: actorV, orderId: v.id("fulfillmentOrders") },
  handler: (ctx, args) => issueDraft(ctx, args.orderId),
});
