import { paginationOptsValidator } from "convex/server";
import { v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { shopperClientId } from "./commerce";
import { staffQuery } from "./lib/access";
import { resolveStorefrontPrice } from "./lib/clientCatalog";
import { actorV, refuse, requireNote } from "./lib/command";
import { packingSlipName } from "./lib/domain";
import { businessDay } from "./lib/licenses";
import {
  buyerRx,
  eligibilityLine,
  eligibilityRecord,
  INVOICE_METHOD_TITLE,
  paymentPlan,
  TERMS_METHOD_TITLE,
  type EligibilityLine,
} from "./lib/payment";
import { issueInvoice } from "./invoices";
import { loadThsRetailPriceForSku } from "./lib/listings";
import {
  applyPayment,
  isReleasedForFulfillment,
  loadOrderFacts,
  refreshOrder,
  releaseOrderForFulfillment,
  setTaskStatus,
} from "./lib/orderFlow";
import { linesFromItems, matchSku, writeOrderLines } from "./lib/orderLines";
import { lineQuantities, orderQueueV } from "./lib/orders";
import { enqueueStockJob } from "./lib/qboJobs";
import { moveCounted } from "./lib/queues";
import { setJobState } from "./lib/shipstationJobs";
import { available, mainLevel, moveStock } from "./lib/stock";
import { checkTermsOrder, paymentTermsFor, type OrderPaymentTerms } from "./lib/terms";
import { clientTermsLedger } from "./lib/termsLedger";
import { storefrontAddress, storefrontOrderLine } from "./schema";

const THS_STOREFRONT_SLUG = "ths";

const shipToV = {
  shipToName: v.string(),
  shipToAddress1: v.string(),
  shipToAddress2: v.optional(v.string()),
  shipToCity: v.string(),
  shipToState: v.string(),
  shipToPostcode: v.string(),
  shipToCountry: v.optional(v.string()),
};

type ShipTo = {
  shipToName: string;
  shipToAddress1: string;
  shipToAddress2?: string;
  shipToCity: string;
  shipToState: string;
  shipToPostcode: string;
  shipToCountry?: string;
};

type Item = { sku: string; quantity: number; sellUnitPrice?: number };
type Resolved = {
  sku: Doc<"skus">;
  quantity: number;
  wholesaleUnitPrice: number;
  sellUnitPrice: number;
};
type Resolution =
  | { ok: true; rows: Resolved[] }
  | { ok: false; reason: string; detail: string };

function roundCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

async function storefrontBySlug(ctx: MutationCtx, slug: string) {
  const storefront = await ctx.db
    .query("storefronts")
    .withIndex("by_slug", (q) => q.eq("slug", slug.trim().toLowerCase()))
    .unique();
  if (!storefront || storefront.status !== "active") return null;
  const client = await ctx.db.get(storefront.clientId);
  if (!client || client.status !== "active") return null;
  return { storefront, client };
}

export async function resolveItems(
  ctx: MutationCtx,
  storefront: Doc<"storefronts">,
  client: Doc<"clients">,
  items: Item[],
): Promise<Resolution> {
  if (items.length === 0)
    return {
      ok: false,
      reason: "no_lines",
      detail: "The order has no lines with a SKU.",
    };
  const rows: Resolved[] = [];
  let thsStorefrontLoaded = false;
  let thsStorefrontId: Id<"storefronts"> | null = null;
  const getThsStorefrontId = async (): Promise<Id<"storefronts"> | null> => {
    if (thsStorefrontLoaded) return thsStorefrontId;
    const thsDoc = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", THS_STOREFRONT_SLUG))
      .unique();
    thsStorefrontId = thsDoc?._id ?? null;
    thsStorefrontLoaded = true;
    return thsStorefrontId;
  };

  for (const item of items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) {
      return {
        ok: false,
        reason: "invalid_quantity",
        detail: `${item.sku} has quantity ${item.quantity}.`,
      };
    }
    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", item.sku.trim()))
      .unique();
    if (!sku)
      return {
        ok: false,
        reason: "unknown_sku",
        detail: `No product has SKU ${item.sku}.`,
      };
    const listing = await ctx.db
      .query("storefrontListings")
      .withIndex("by_storefront_sku", (q) =>
        q.eq("storefrontId", storefront._id).eq("skuId", sku._id),
      )
      .unique();
    if (!listing?.active)
      return {
        ok: false,
        reason: "not_listed",
        detail: `${sku.sku} is not listed on ${storefront.name}.`,
      };
    const wholesale = await ctx.db
      .query("wholesalePrices")
      .withIndex("by_client_sku", (q) =>
        q.eq("clientId", client._id).eq("skuId", sku._id),
      )
      .unique();
    let resolvedWholesale: number | null = wholesale
      ? wholesale.unitPrice
      : null;
    if (
      resolvedWholesale === null &&
      storefront.slug !== THS_STOREFRONT_SLUG &&
      client.pricingRule &&
      client.pricingRule.kind !== "manual"
    ) {
      const needsThsRetail =
        client.pricingRule.kind === "retail_discount" ||
        client.pricingRule.kind === "match_ths_retail";
      const thsRetailPrice = needsThsRetail
        ? await loadThsRetailPriceForSku(ctx, sku, await getThsStorefrontId())
        : null;
      const computed = resolveStorefrontPrice({
        pricingRule: client.pricingRule,
        cost: sku.cost,
        thsRetailPrice,
      });
      if (computed.price > 0) {
        resolvedWholesale = computed.price;
      }
    }
    if (resolvedWholesale === null && storefront.slug !== THS_STOREFRONT_SLUG)
      return {
        ok: false,
        reason: "no_wholesale_price",
        detail: `${sku.sku} has no wholesale price for ${client.name}.`,
      };
    const unitPrice =
      resolvedWholesale ?? item.sellUnitPrice ?? listing.retailPrice;
    rows.push({
      sku,
      quantity: item.quantity,
      wholesaleUnitPrice: unitPrice,
      sellUnitPrice: item.sellUnitPrice ?? unitPrice,
    });
  }
  return { ok: true, rows };
}

/** Inserts the order and reserves each line's ship quantity from free, paid or not. */
export async function insertOrder(
  ctx: MutationCtx,
  input: {
    storefront: Doc<"storefronts">;
    client: Doc<"clients">;
    externalOrderId: string;
    shipTo: ShipTo;
    channel: NonNullable<Doc<"fulfillmentOrders">["channel"]>;
    rows: Resolved[];
    actorId?: string;
    paymentTerms?: OrderPaymentTerms;
  },
): Promise<Id<"fulfillmentOrders">> {
  const slip = packingSlipName({
    clientName: input.client.name,
    packingSlipName: input.client.packingSlipName,
    hideSupplierIdentity: input.client.hideSupplierIdentity,
  });
  const orderId = await ctx.db.insert("fulfillmentOrders", {
    storefrontId: input.storefront._id,
    externalOrderId: input.externalOrderId,
    status: "received",
    shipToName: input.shipTo.shipToName.trim(),
    shipToAddress1: input.shipTo.shipToAddress1.trim(),
    shipToAddress2: input.shipTo.shipToAddress2?.trim() || undefined,
    shipToCity: input.shipTo.shipToCity.trim(),
    shipToState: input.shipTo.shipToState.trim(),
    shipToPostcode: input.shipTo.shipToPostcode.trim(),
    shipToCountry: input.shipTo.shipToCountry?.trim() || "US",
    wholesaleTotal: roundCents(
      input.rows.reduce(
        (sum, row) => sum + row.wholesaleUnitPrice * row.quantity,
        0,
      ),
    ),
    sellTotal: roundCents(
      input.rows.reduce(
        (sum, row) => sum + row.sellUnitPrice * row.quantity,
        0,
      ),
    ),
    channel: input.channel,
    paymentStatus: "unpaid",
    ...(input.paymentTerms ? { paymentTerms: input.paymentTerms } : {}),
    packingSlipName: slip.soldBy,
  });
  let anyReserved = false;
  for (const row of input.rows) {
    const shipQty = Math.min(
      row.quantity,
      available(await mainLevel(ctx, row.sku._id)),
    );
    if (shipQty > 0) {
      await moveStock(ctx, {
        skuId: row.sku._id,
        effect: { kind: "reserve", quantity: shipQty },
        cause: { orderId, actorId: input.actorId },
      });
      anyReserved = true;
    }
    await ctx.db.insert("fulfillmentLines", {
      orderId,
      skuId: row.sku._id,
      quantity: row.quantity,
      wholesaleUnitPrice: row.wholesaleUnitPrice,
      shipQty,
      procureQty: row.quantity - shipQty,
      sellUnitPrice: row.sellUnitPrice,
    });
  }
  if (anyReserved) await ctx.db.patch(orderId, { status: "reserved" });
  return orderId;
}

export async function prepareRoutineOrder(ctx: MutationCtx, input: {
  plan: Doc<"routinePurchases">; quote: Doc<"routineOccurrences">["quote"]; reference: string;
}): Promise<{ kind: "prepared"; storefrontOrderId: Id<"storefrontOrders">; fulfillmentOrderId: Id<"fulfillmentOrders"> } | { kind: "blocked"; reason: string }> {
  const { plan, quote, reference } = input;
  const found = await storefrontBySlug(ctx, THS_STOREFRONT_SLUG);
  if (!found) return { kind: "blocked", reason: "storefront_unavailable" };
  const resolved = await resolveItems(ctx, found.storefront, found.client, quote.lines.map(line => ({ sku: line.sku, quantity: line.quantity, sellUnitPrice: line.unitPriceCents / 100 })));
  if (!resolved.ok) return { kind: "blocked", reason: resolved.reason };
  for (const row of resolved.rows) {
    if (!row.sku.weightOz || row.sku.weightOz <= 0) return { kind: "blocked", reason: "missing_measurements" };
    if (available(await mainLevel(ctx, row.sku._id)) < row.quantity) return { kind: "blocked", reason: "insufficient_stock" };
  }
  const fulfillmentOrderId = await insertOrder(ctx, {
    storefront: found.storefront, client: found.client, externalOrderId: reference,
    shipTo: { shipToName: `${plan.shipping.firstName} ${plan.shipping.lastName}`, shipToAddress1: plan.shipping.address1, shipToAddress2: plan.shipping.address2, shipToCity: plan.shipping.city, shipToState: plan.shipping.state, shipToPostcode: plan.shipping.postcode, shipToCountry: plan.shipping.country },
    channel: "ths", rows: resolved.rows, actorId: plan.ownerClerkUserId,
  });
  const at = Date.now();
  const eligibility = eligibilityRecord(
    resolved.rows.map((row) => eligibilityLine(row.sku)),
    buyerRx(await ctx.db.get(plan.clientId), plan.shipping.state, businessDay(at)),
    { method: "card", shipToState: plan.shipping.state, at },
  );
  const storefrontOrderId = await ctx.db.insert("storefrontOrders", {
    storefrontId: found.storefront._id, customerId: plan.customerId, clientId: plan.clientId,
    clerkUserId: plan.ownerClerkUserId, orderNumber: reference.toUpperCase(), status: "pending",
    email: plan.ownerVerifiedEmail, total: quote.totalCents / 100, currency: "USD", environment: plan.target.environment,
    billing: plan.billing, shipping: plan.shipping, fulfillmentOrderId, source: "recurring", paymentMethodTitle: "Saved card", createdAt: at, eligibility,
    lineItems: quote.lines.map(line => ({ sku: line.sku, title: line.title, slug: line.slug, quantity: line.quantity, unitPrice: line.unitPriceCents / 100, lineTotal: line.lineTotalCents / 100, purchaseType: "one_time" })),
  });
  await refreshOrder(ctx, fulfillmentOrderId);
  return { kind: "prepared", storefrontOrderId, fulfillmentOrderId };
}

export async function completeRoutineOrder(ctx: MutationCtx, occurrence: Doc<"routineOccurrences">, payment: { id: string; receiptUrl?: string }) {
  const order = await ctx.db.get(occurrence.storefrontOrderId);
  if (!order) throw new Error("Routine order missing.");
  if (order.squarePaymentId) {
    if (order.squarePaymentId !== payment.id) throw new Error("Routine payment mismatch.");
    return;
  }
  const duplicate = await ctx.db.query("storefrontOrders").withIndex("by_square_payment", q => q.eq("squarePaymentId", payment.id)).unique();
  if (duplicate) throw new Error("Payment already belongs to another order.");
  await ctx.db.patch(order._id, { status: "processing", squarePaymentId: payment.id, receiptUrl: payment.receiptUrl, queue: "accepted" });
  await moveCounted(ctx, "checkout", order.queue, "accepted");
  await applyPayment(ctx, occurrence.fulfillmentOrderId, { kind: "square", paymentId: payment.id, status: "COMPLETED", at: Date.now() });
  const customer = await ctx.db.get(order.customerId);
  if (!customer) throw new Error("Routine customer missing.");
  await ctx.db.patch(customer._id, { ordersCount: customer.ordersCount + 1, totalSpent: roundCents(customer.totalSpent + order.total) });
  const recorded = await ctx.db.get(order._id);
  if (!recorded) throw new Error("Routine order missing.");
  await writeOrderLines(ctx, recorded, await linesFromItems(ctx, recorded));
}

export async function releaseRoutineOrder(ctx: MutationCtx, occurrence: Doc<"routineOccurrences">) {
  const order = await ctx.db.get(occurrence.fulfillmentOrderId);
  if (!order) throw new Error("Routine fulfillment missing.");
  if (order.status === "cancelled") { await ctx.db.patch(occurrence.storefrontOrderId, { status: "cancelled" }); return; }
  if (order.paymentStatus === "paid" || order.status === "shipped") throw new Error("Cannot release paid routine order.");
  await releaseAndClose(ctx, order, "recurring");
  await refreshOrder(ctx, order._id);
  await ctx.db.patch(occurrence.storefrontOrderId, { status: "cancelled" });
}

const checkoutResultV = v.object({
  storefrontOrderId: v.id("storefrontOrders"),
  orderNumber: v.string(),
  customerId: v.id("storefrontCustomers"),
  fulfillment: v.union(
    v.object({
      kind: v.literal("accepted"),
      orderId: v.id("fulfillmentOrders"),
    }),
    v.object({ kind: v.literal("held"), reason: v.string() }),
  ),
});

function checkoutResult(order: Doc<"storefrontOrders">) {
  return {
    storefrontOrderId: order._id,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    fulfillment: order.fulfillmentOrderId
      ? { kind: "accepted" as const, orderId: order.fulfillmentOrderId }
      : {
          kind: "held" as const,
          reason: order.fulfillmentHold?.reason ?? "unknown",
        },
  };
}

async function fulfillCheckout(
  ctx: MutationCtx,
  storefrontOrder: Doc<"storefrontOrders">,
  actorId?: string,
) {
  const found = await storefrontBySlug(ctx, THS_STOREFRONT_SLUG);
  const squarePaymentIdForLookup = storefrontOrder.squarePaymentId;
  if (found && squarePaymentIdForLookup) {
    const existing = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_storefront_external", (q) =>
        q
          .eq("storefrontId", found.storefront._id)
          .eq("externalOrderId", squarePaymentIdForLookup),
      )
      .unique();
    if (existing) {
      await ctx.db.patch(storefrontOrder._id, {
        fulfillmentOrderId: existing._id,
        fulfillmentHold: undefined,
        queue: "accepted",
      });
      await moveCounted(ctx, "checkout", storefrontOrder.queue, "accepted");
      if (storefrontOrder.status === "processing")
        await applyPayment(ctx, existing._id, {
          kind: "square",
          paymentId: squarePaymentIdForLookup,
          status: "COMPLETED",
          at: storefrontOrder.createdAt,
        });
      return;
    }
  }
  const items = storefrontOrder.lineItems.map((line) => ({
    sku: line.sku,
    quantity: line.quantity,
    sellUnitPrice: line.unitPrice,
  }));
  const resolved: Resolution = found
    ? await resolveItems(ctx, found.storefront, found.client, items)
    : {
        ok: false,
        reason: "no_storefront",
        detail: "The THS storefront or its client is missing or paused.",
      };
  const squarePaymentId =
    storefrontOrder.squarePaymentId ?? storefrontOrder.orderNumber;
  if (!found || !resolved.ok) {
    const hold = resolved.ok
      ? { reason: "no_storefront", detail: "" }
      : { reason: resolved.reason, detail: resolved.detail };
    await ctx.db.patch(storefrontOrder._id, {
      fulfillmentHold: { ...hold, at: Date.now() },
      queue: "held",
    });
    await moveCounted(ctx, "checkout", storefrontOrder.queue, "held");
    return;
  }
  const orderId = await insertOrder(ctx, {
    storefront: found.storefront,
    client: found.client,
    externalOrderId: squarePaymentId,
    shipTo: {
      shipToName:
        `${storefrontOrder.shipping.firstName} ${storefrontOrder.shipping.lastName}`.trim(),
      shipToAddress1: storefrontOrder.shipping.address1,
      shipToAddress2: storefrontOrder.shipping.address2,
      shipToCity: storefrontOrder.shipping.city,
      shipToState: storefrontOrder.shipping.state,
      shipToPostcode: storefrontOrder.shipping.postcode,
      shipToCountry: storefrontOrder.shipping.country,
    },
    channel: "ths",
    rows: resolved.rows,
    actorId,
  });
  await ctx.db.patch(storefrontOrder._id, {
    fulfillmentOrderId: orderId,
    queue: "accepted",
  });
  await moveCounted(ctx, "checkout", storefrontOrder.queue, "accepted");
  if (
    storefrontOrder.status === "processing" &&
    storefrontOrder.squarePaymentId
  ) {
    await applyPayment(ctx, orderId, {
      kind: "square",
      paymentId: storefrontOrder.squarePaymentId,
      status: "COMPLETED",
      at: storefrontOrder.createdAt,
    });
  } else {
    await refreshOrder(ctx, orderId);
  }
}

const checkoutBuyerV = v.object({
  clerkUserId: v.string(),
  email: v.string(),
  verifiedEmail: v.optional(v.string()),
  firstName: v.optional(v.string()),
  lastName: v.optional(v.string()),
  billing: storefrontAddress,
  shipping: storefrontAddress,
});
type CheckoutBuyer = Infer<typeof checkoutBuyerV>;

/**
 * The buyer's THS customer row, created on first checkout, and the client the
 * order is for. Only Clerk's verified email proves the client; the typed
 * checkout `email` proves nothing, so the client is read before it is saved.
 */
async function checkoutBuyer(ctx: MutationCtx, storefrontId: Id<"storefronts">, args: CheckoutBuyer) {
  const clerkUserId = args.clerkUserId.trim();
  const email = args.email.trim().toLowerCase();
  let customer = await ctx.db
    .query("storefrontCustomers")
    .withIndex("by_storefront_clerk", (q) => q.eq("storefrontId", storefrontId).eq("clerkUserId", clerkUserId))
    .unique();
  if (!customer) {
    const customerId = await ctx.db.insert("storefrontCustomers", {
      storefrontId,
      clerkUserId,
      email,
      firstName: args.firstName?.trim() || undefined,
      lastName: args.lastName?.trim() || undefined,
      billing: args.billing,
      shipping: args.shipping,
      ordersCount: 0,
      totalSpent: 0,
    });
    customer = await ctx.db.get(customerId);
    if (!customer) throw new Error("Unable to create customer.");
  }
  const clientId = await shopperClientId(
    ctx,
    { clerkUserId, verifiedEmail: args.verifiedEmail?.trim().toLowerCase() || null },
    customer,
  );
  return { clerkUserId, email, customer, clientId };
}

async function countOrder(ctx: MutationCtx, customer: Doc<"storefrontCustomers">, args: CheckoutBuyer, total: number) {
  await ctx.db.patch(customer._id, {
    email: args.email.trim().toLowerCase(),
    firstName: args.firstName?.trim() || customer.firstName,
    lastName: args.lastName?.trim() || customer.lastName,
    billing: args.billing,
    shipping: args.shipping,
    ordersCount: customer.ordersCount + 1,
    totalSpent: roundCents(customer.totalSpent + total),
  });
}

/**
 * Records the shopper's order and its fulfillment order in one transaction,
 * keyed on the Square payment id. A line the warehouse cannot resolve holds
 * the fulfillment instead of losing the paid storefront record. The order is
 * for the shopper's client, which only Clerk's verified email can prove; the
 * typed checkout `email` proves nothing.
 */
export const acceptCheckout = internalMutation({
  args: {
    ...checkoutBuyerV.fields,
    squarePaymentId: v.string(),
    paymentStatus: v.optional(v.string()),
    total: v.number(),
    environment: v.union(v.literal("sandbox"), v.literal("live")),
    receiptUrl: v.optional(v.string()),
    lineItems: v.array(storefrontOrderLine),
  },
  returns: checkoutResultV,
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_square_payment", (q) =>
        q.eq("squarePaymentId", args.squarePaymentId),
      )
      .unique();
    if (existing) return checkoutResult(existing);

    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", THS_STOREFRONT_SLUG))
      .unique();
    if (!storefront)
      refuse("no_storefront", "THS storefront is not configured.");
    const { clerkUserId, email, customer, clientId } = await checkoutBuyer(ctx, storefront._id, args);
    const suffix = args.squarePaymentId
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(-8)
      .toUpperCase();
    const completed = args.paymentStatus?.toUpperCase() === "COMPLETED";
    const at = Date.now();
    const lines = await Promise.all(
      args.lineItems.map(async (item): Promise<EligibilityLine> => {
        const sku = await matchSku(ctx, { wooIds: [], sku: item.sku });
        return sku ? eligibilityLine(sku) : { sku: item.sku, class: "unclassified" };
      }),
    );
    const client = clientId ? await ctx.db.get(clientId) : null;
    const storefrontOrderId = await ctx.db.insert("storefrontOrders", {
      storefrontId: storefront._id,
      customerId: customer._id,
      clientId: clientId ?? undefined,
      clerkUserId,
      squarePaymentId: args.squarePaymentId,
      orderNumber: `SQ-${suffix || Date.now().toString(36).toUpperCase()}`,
      status: completed ? "processing" : "pending",
      email,
      total: args.total,
      currency: "USD",
      environment: args.environment,
      receiptUrl: args.receiptUrl,
      billing: args.billing,
      shipping: args.shipping,
      lineItems: args.lineItems,
      createdAt: at,
      eligibility: eligibilityRecord(lines, buyerRx(client, args.shipping.state, businessDay(at)), {
        method: "card",
        shipToState: args.shipping.state,
        at,
      }),
    });
    await countOrder(ctx, customer, args, args.total);
    const recorded = await ctx.db.get(storefrontOrderId);
    if (!recorded) throw new Error("Storefront order vanished.");
    await writeOrderLines(ctx, recorded, await linesFromItems(ctx, recorded));
    await fulfillCheckout(ctx, recorded);
    const final = await ctx.db.get(storefrontOrderId);
    if (!final) throw new Error("Storefront order vanished.");
    return checkoutResult(final);
  },
});

const invoiceOrderV = v.object({
  storefrontOrderId: v.id("storefrontOrders"),
  orderNumber: v.string(),
  invoiceNumber: v.string(),
  total: v.number(),
});

async function invoiceOrderResult(ctx: MutationCtx, order: Doc<"storefrontOrders">) {
  const invoice = order.fulfillmentOrderId
    ? await ctx.db
        .query("customerInvoices")
        .withIndex("by_order", (q) => q.eq("orderId", order.fulfillmentOrderId!))
        .unique()
    : null;
  if (!invoice?.invoiceNumber) throw new Error("Invoice order has no issued invoice.");
  return { storefrontOrderId: order._id, orderNumber: order.orderNumber, invoiceNumber: invoice.invoiceNumber, total: order.total };
}

async function allocateOrderNumber(
  ctx: MutationCtx,
  storefrontId: Id<"storefronts">,
  prefix: "BT" | "NT",
): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const orderNumber = `${prefix}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
    const taken = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_storefront_external", (q) => q.eq("storefrontId", storefrontId).eq("externalOrderId", orderNumber))
      .first();
    if (!taken) return orderNumber;
  }
  throw new Error("Could not allocate an order number.");
}

const termsOrderV = v.object({
  storefrontOrderId: v.id("storefrontOrders"),
  orderNumber: v.string(),
  invoiceNumber: v.string(),
  total: v.number(),
  dueDay: v.string(),
  netDays: v.number(),
});

async function termsOrderResult(ctx: MutationCtx, order: Doc<"storefrontOrders">) {
  const base = await invoiceOrderResult(ctx, order);
  const fulfillment = order.fulfillmentOrderId ? await ctx.db.get(order.fulfillmentOrderId) : null;
  if (!fulfillment?.paymentTerms) throw new Error("Net 30 order has no payment terms.");
  return {
    ...base,
    dueDay: fulfillment.paymentTerms.dueDay,
    netDays: fulfillment.paymentTerms.netDays,
  };
}

/**
 * An order whose payment plan is invoice: the storefront order, the unpaid
 * fulfillment order that reserves stock, and the issued invoice, in one
 * transaction. It ships after staff confirm the bank transfer. The same
 * attempt key returns the first order. Nothing is charged, so a line the
 * warehouse cannot resolve refuses the order instead of holding it.
 */
export const placeInvoiceOrder = internalMutation({
  args: {
    ...checkoutBuyerV.fields,
    attemptKey: v.string(),
    lineItems: v.array(storefrontOrderLine),
  },
  returns: invoiceOrderV,
  handler: async (ctx, args) => {
    const attemptKey = args.attemptKey.trim();
    if (!attemptKey || attemptKey.length > 100) refuse("invalid", "A checkout attempt key is required.");
    const prior = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_checkout_attempt", (q) => q.eq("checkoutAttempt", attemptKey))
      .unique();
    if (prior) {
      if (prior.clerkUserId !== args.clerkUserId.trim()) refuse("attempt_taken", "Start checkout again.");
      return await invoiceOrderResult(ctx, prior);
    }

    const found = await storefrontBySlug(ctx, THS_STOREFRONT_SLUG);
    if (!found) refuse("no_storefront", "The THS storefront or its client is missing or paused.");
    const resolved = await resolveItems(
      ctx,
      found.storefront,
      found.client,
      args.lineItems.map((line) => ({ sku: line.sku, quantity: line.quantity, sellUnitPrice: line.unitPrice })),
    );
    if (!resolved.ok) refuse(resolved.reason, resolved.detail);
    const { clerkUserId, email, customer, clientId } = await checkoutBuyer(ctx, found.storefront._id, args);
    const client = clientId ? await ctx.db.get(clientId) : null;
    const at = Date.now();
    const lines = resolved.rows.map((row) => eligibilityLine(row.sku));
    const rx = buyerRx(client, args.shipping.state, businessDay(at));
    const plan = paymentPlan(lines, rx);
    if (plan.kind !== "pay" || plan.method !== "invoice") refuse("not_invoice", "This cart is not paid by invoice. Review your order and try again.");
    if (plan.removed.length > 0) refuse("lines_removed", "Some products in your cart can't be ordered. Review your order and try again.");

    const total = roundCents(args.lineItems.reduce((sum, line) => sum + line.lineTotal, 0));
    const orderNumber = await allocateOrderNumber(ctx, found.storefront._id, "BT");
    const fulfillmentOrderId = await insertOrder(ctx, {
      storefront: found.storefront,
      client: found.client,
      externalOrderId: orderNumber,
      shipTo: {
        shipToName: `${args.shipping.firstName} ${args.shipping.lastName}`.trim(),
        shipToAddress1: args.shipping.address1,
        shipToAddress2: args.shipping.address2,
        shipToCity: args.shipping.city,
        shipToState: args.shipping.state,
        shipToPostcode: args.shipping.postcode,
        shipToCountry: args.shipping.country,
      },
      channel: "ths",
      rows: resolved.rows,
    });
    await refreshOrder(ctx, fulfillmentOrderId);
    const storefrontOrderId = await ctx.db.insert("storefrontOrders", {
      storefrontId: found.storefront._id,
      customerId: customer._id,
      clientId: clientId ?? undefined,
      clerkUserId,
      orderNumber,
      status: "pending",
      email,
      total,
      currency: "USD",
      paymentMethodTitle: INVOICE_METHOD_TITLE,
      source: "invoice",
      checkoutAttempt: attemptKey,
      fulfillmentOrderId,
      queue: "accepted",
      billing: args.billing,
      shipping: args.shipping,
      lineItems: args.lineItems,
      createdAt: at,
      eligibility: eligibilityRecord(lines, rx, { method: plan.method, shipToState: args.shipping.state, at }),
    });
    await moveCounted(ctx, "checkout", undefined, "accepted");
    await countOrder(ctx, customer, args, total);
    const recorded = await ctx.db.get(storefrontOrderId);
    if (!recorded) throw new Error("Storefront order vanished.");
    await writeOrderLines(ctx, recorded, await linesFromItems(ctx, recorded));

    const billing = args.billing;
    const invoice = await issueInvoice(ctx, fulfillmentOrderId, {
      billToName: billing.company?.trim() || `${billing.firstName} ${billing.lastName}`.trim(),
      billToAddress1: billing.address1,
      billToAddress2: billing.address2 || undefined,
      billToCity: billing.city,
      billToState: billing.state,
      billToPostcode: billing.postcode,
      billToCountry: billing.country,
    });
    await ctx.scheduler.runAfter(0, internal.memberMail.send, {
      event: {
        kind: "invoice_issued",
        to: email,
        contactName: args.billing.firstName.trim() || undefined,
        clientName: client?.name,
        orderId: storefrontOrderId,
        orderNumber,
        invoiceNumber: invoice.invoiceNumber,
        total,
        lines: args.lineItems.map((line) => ({ title: line.title, sku: line.sku, quantity: line.quantity, lineTotal: line.lineTotal })),
      },
    });
    return { storefrontOrderId, orderNumber, invoiceNumber: invoice.invoiceNumber, total };
  },
});

/**
 * An order placed on Net 30 terms: validates SKU/Rx eligibility and the client's
 * live Net 30 standing (approved membership, active terms, no past-due unpaid
 * invoice, and unpaid balance + total <= credit limit), then creates the storefront
 * order, releases the unpaid fulfillment order straight into stock/shipping, and
 * issues the Net 30 invoice in one transaction.
 */
export const placeTermsOrder = internalMutation({
  args: {
    ...checkoutBuyerV.fields,
    attemptKey: v.string(),
    lineItems: v.array(storefrontOrderLine),
  },
  returns: termsOrderV,
  handler: async (ctx, args) => {
    const attemptKey = args.attemptKey.trim();
    if (!attemptKey || attemptKey.length > 100) refuse("invalid", "A checkout attempt key is required.");
    const prior = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_checkout_attempt", (q) => q.eq("checkoutAttempt", attemptKey))
      .unique();
    if (prior) {
      if (prior.clerkUserId !== args.clerkUserId.trim() || prior.source !== "terms") {
        refuse("attempt_taken", "Start checkout again.");
      }
      return await termsOrderResult(ctx, prior);
    }

    for (const line of args.lineItems) {
      if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0) {
        refuse("invalid_price", "Line prices must be zero or greater.");
      }
    }

    const found = await storefrontBySlug(ctx, THS_STOREFRONT_SLUG);
    if (!found) refuse("no_storefront", "The THS storefront or its client is missing or paused.");
    const resolved = await resolveItems(
      ctx,
      found.storefront,
      found.client,
      args.lineItems.map((line) => ({ sku: line.sku, quantity: line.quantity, sellUnitPrice: line.unitPrice })),
    );
    if (!resolved.ok) refuse(resolved.reason, resolved.detail);

    const { clerkUserId, email, customer, clientId } = await checkoutBuyer(ctx, found.storefront._id, args);
    const client = clientId ? await ctx.db.get(clientId) : null;
    const at = Date.now();
    const today = businessDay(at);
    const lines = resolved.rows.map((row) => eligibilityLine(row.sku));
    const rx = buyerRx(client, args.shipping.state, today);
    const plan = paymentPlan(lines, rx);
    if (plan.kind !== "pay") {
      refuse("nothing_to_pay", "Nothing in your cart can be ordered for this address. Review your order and try again.");
    }
    if (plan.removed.length > 0) {
      refuse("lines_removed", "Some products in your cart can't be ordered. Review your order and try again.");
    }

    const total = roundCents(
      resolved.rows.reduce((sum, row) => sum + roundCents(row.sellUnitPrice * row.quantity), 0),
    );
    const orderTotalCents = Math.round(total * 100);
    const ledger = client
      ? await clientTermsLedger(ctx, client._id, today)
      : { unpaidCents: 0, pastDueCount: 0, openOrderCount: 0, openOrders: [] };
    const decision = checkTermsOrder({
      membershipApproved: client?.membership?.status === "approved",
      creditTerms: client?.creditTerms,
      unpaidCents: ledger.unpaidCents,
      pastDueCount: ledger.pastDueCount,
      orderTotalCents,
    });
    if (!decision.ok) refuse(decision.code, decision.message);

    const paymentTerms = paymentTermsFor(at, today, decision.netDays);
    const orderNumber = await allocateOrderNumber(ctx, found.storefront._id, "NT");
    const fulfillmentOrderId = await insertOrder(ctx, {
      storefront: found.storefront,
      client: found.client,
      externalOrderId: orderNumber,
      shipTo: {
        shipToName: `${args.shipping.firstName} ${args.shipping.lastName}`.trim(),
        shipToAddress1: args.shipping.address1,
        shipToAddress2: args.shipping.address2,
        shipToCity: args.shipping.city,
        shipToState: args.shipping.state,
        shipToPostcode: args.shipping.postcode,
        shipToCountry: args.shipping.country,
      },
      channel: "ths",
      rows: resolved.rows,
      paymentTerms,
    });
    await releaseOrderForFulfillment(ctx, fulfillmentOrderId);

    const storefrontOrderId = await ctx.db.insert("storefrontOrders", {
      storefrontId: found.storefront._id,
      customerId: customer._id,
      clientId: clientId ?? undefined,
      clerkUserId,
      orderNumber,
      status: "processing",
      email,
      total,
      currency: "USD",
      paymentMethodTitle: TERMS_METHOD_TITLE,
      source: "terms",
      checkoutAttempt: attemptKey,
      fulfillmentOrderId,
      queue: "accepted",
      billing: args.billing,
      shipping: args.shipping,
      lineItems: args.lineItems,
      createdAt: at,
      eligibility: eligibilityRecord(lines, rx, { method: "terms", shipToState: args.shipping.state, at }),
    });
    await moveCounted(ctx, "checkout", undefined, "accepted");
    await countOrder(ctx, customer, args, total);
    const recorded = await ctx.db.get(storefrontOrderId);
    if (!recorded) throw new Error("Storefront order vanished.");
    await writeOrderLines(ctx, recorded, await linesFromItems(ctx, recorded));

    const billing = args.billing;
    const invoice = await issueInvoice(
      ctx,
      fulfillmentOrderId,
      {
        billToName: billing.company?.trim() || `${billing.firstName} ${billing.lastName}`.trim(),
        billToAddress1: billing.address1,
        billToAddress2: billing.address2 || undefined,
        billToCity: billing.city,
        billToState: billing.state,
        billToPostcode: billing.postcode,
        billToCountry: billing.country,
      },
      paymentTerms,
    );
    await ctx.scheduler.runAfter(0, internal.memberMail.send, {
      event: {
        kind: "invoice_issued",
        to: email,
        contactName: args.billing.firstName.trim() || undefined,
        clientName: client?.name,
        orderId: storefrontOrderId,
        orderNumber,
        invoiceNumber: invoice.invoiceNumber,
        total,
        paymentTerms: { netDays: paymentTerms.netDays, dueDay: paymentTerms.dueDay },
        lines: args.lineItems.map((line) => ({ title: line.title, sku: line.sku, quantity: line.quantity, lineTotal: line.lineTotal })),
      },
    });
    return {
      storefrontOrderId,
      orderNumber,
      invoiceNumber: invoice.invoiceNumber,
      total,
      dueDay: paymentTerms.dueDay,
      netDays: paymentTerms.netDays,
    };
  },
});

export const retryHeldCheckout = internalMutation({
  args: { actor: actorV, storefrontOrderId: v.id("storefrontOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.storefrontOrderId);
    if (!order) refuse("not_found", "Storefront order not found.");
    if (order.wooCommerceId !== undefined)
      refuse("imported", "WooCommerce orders were fulfilled outside the warehouse.");
    if (order.fulfillmentOrderId) return checkoutResult(order);
    await fulfillCheckout(ctx, order, args.actor.userId);
    const final = await ctx.db.get(order._id);
    if (!final) throw new Error("Storefront order vanished.");
    return checkoutResult(final);
  },
});

export const dismissHeldCheckout = internalMutation({
  args: {
    actor: actorV,
    storefrontOrderId: v.id("storefrontOrders"),
    note: v.string(),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.storefrontOrderId);
    if (!order) refuse("not_found", "Storefront order not found.");
    if (order.queue !== "held")
      refuse("not_held", "This storefront order is not held.");
    const note = requireNote(args.note, "Dismissing a held checkout");
    await ctx.db.patch(order._id, {
      queue: "accepted",
      fulfillmentHold: {
        reason: order.fulfillmentHold?.reason ?? "unknown",
        detail: `Dismissed by ${args.actor.userId}: ${note}`,
        at: Date.now(),
      },
    });
    await moveCounted(ctx, "checkout", "held", "accepted");
    return { kind: "dismissed" as const };
  },
});

export const createManual = internalMutation({
  args: {
    actor: actorV,
    storefrontSlug: v.string(),
    externalOrderId: v.string(),
    ...shipToV,
    items: v.array(
      v.object({
        sku: v.string(),
        quantity: v.number(),
        sellUnitPrice: v.optional(v.number()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const found = await storefrontBySlug(ctx, args.storefrontSlug);
    if (!found)
      refuse(
        "no_storefront",
        `Unknown or paused storefront ${args.storefrontSlug}.`,
      );
    const externalOrderId = args.externalOrderId.trim();
    if (!externalOrderId) refuse("invalid", "Their order ID is required.");
    const existing = await ctx.db
      .query("fulfillmentOrders")
      .withIndex("by_storefront_external", (q) =>
        q
          .eq("storefrontId", found.storefront._id)
          .eq("externalOrderId", externalOrderId),
      )
      .unique();
    if (existing) return { kind: "existing" as const, orderId: existing._id };
    const resolved = await resolveItems(
      ctx,
      found.storefront,
      found.client,
      args.items,
    );
    if (!resolved.ok) refuse(resolved.reason, resolved.detail);
    const orderId = await insertOrder(ctx, {
      storefront: found.storefront,
      client: found.client,
      externalOrderId,
      shipTo: args,
      channel: "manual",
      rows: resolved.rows,
      actorId: args.actor.userId,
    });
    await refreshOrder(ctx, orderId);
    return { kind: "created" as const, orderId };
  },
});

/** Staff payment confirmation. The note is the audit evidence; there is no public paid flag. */
export const confirmPayment = internalMutation({
  args: { actor: actorV, orderId: v.id("fulfillmentOrders"), note: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) refuse("not_found", "Order not found.");
    if (order.status === "cancelled")
      refuse("cancelled", "A cancelled order cannot be marked paid.");
    const routine = await ctx.db.query("routineOccurrences").withIndex("by_fulfillment", q => q.eq("fulfillmentOrderId", order._id)).unique();
    if (routine && routine.state.kind !== "ordered") refuse("routine_payment", "Automatic payment must be reconciled through Square.");
    const note = requireNote(args.note, "Marking an order paid");
    const result = await applyPayment(ctx, order._id, {
      kind: "staff",
      actorId: args.actor.userId,
      note,
      at: Date.now(),
    });
    const storefrontOrder = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_fulfillment_order", (q) => q.eq("fulfillmentOrderId", order._id))
      .first();
    if (storefrontOrder?.status === "pending") await ctx.db.patch(storefrontOrder._id, { status: "processing" });
    return { kind: result };
  },
});

async function releaseAndClose(
  ctx: MutationCtx,
  order: Doc<"fulfillmentOrders">,
  actorId: string,
) {
  const lines = await ctx.db
    .query("fulfillmentLines")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();
  for (const line of lines) {
    const { reserved } = lineQuantities(line);
    if (reserved > 0) {
      await moveStock(ctx, {
        skuId: line.skuId,
        effect: { kind: "release", quantity: reserved },
        cause: { orderId: order._id, actorId },
      });
    }
  }
  const tasks = await ctx.db
    .query("procurementTasks")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();
  for (const task of tasks) {
    if (task.status === "open") await setTaskStatus(ctx, task, "cancelled");
  }
  await ctx.db.patch(order._id, {
    status: "cancelled",
    cancelledAt: Date.now(),
    exception: undefined,
  });
}

/**
 * Cancels before ShipStation holds the shipment. Once ShipStation has it, the
 * order waits for staff to void it there; this never pretends the remote work is gone.
 */
export const cancel = internalMutation({
  args: { actor: actorV, orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) refuse("not_found", "Order not found.");
    if (order.status === "cancelled")
      return { kind: "already_cancelled" as const };
    if (order.status === "shipped")
      refuse("dispatched", "A dispatched order cannot be cancelled.");
    const routine = await ctx.db.query("routineOccurrences").withIndex("by_fulfillment", q => q.eq("fulfillmentOrderId", order._id)).unique();
    if (routine && ["sending", "unknown", "payment_pending", "paid"].includes(routine.state.kind)) return { kind: "payment_in_flight" as const };
    const { job, facts } = await loadOrderFacts(ctx, order);
    if (job?.state.kind === "sending" || job?.state.kind === "unknown") {
      return { kind: "shipstation_in_flight" as const };
    }
    if (job?.state.kind === "created" || facts.legacySent) {
      await ctx.db.patch(order._id, {
        exception: {
          kind: "needs_shipstation_void",
          message:
            "Cancel asked for. Void the shipment in ShipStation, then confirm the void here.",
          at: Date.now(),
        },
      });
      await refreshOrder(ctx, order._id);
      return { kind: "needs_shipstation_void" as const };
    }
    if (job)
      await setJobState(ctx, job._id, { kind: "withdrawn", at: Date.now() });
    await releaseAndClose(ctx, order, args.actor.userId);
    await refreshOrder(ctx, order._id);
    return { kind: "cancelled" as const };
  },
});

export const confirmVoided = internalMutation({
  args: { actor: actorV, orderId: v.id("fulfillmentOrders"), note: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) refuse("not_found", "Order not found.");
    const alreadyCancelled = order.status === "cancelled";
    if (alreadyCancelled && order.exception?.kind !== "created_after_cancel")
      return { kind: "already_cancelled" as const };
    if (order.status === "shipped")
      refuse("dispatched", "A dispatched order cannot be cancelled.");
    const routine = await ctx.db.query("routineOccurrences").withIndex("by_fulfillment", q => q.eq("fulfillmentOrderId", order._id)).unique();
    if (routine && ["sending", "unknown", "payment_pending", "paid"].includes(routine.state.kind)) return { kind: "payment_in_flight" as const };
    const note = requireNote(args.note, "Confirming a ShipStation void");
    const { job, facts } = await loadOrderFacts(ctx, order);
    if (job?.state.kind !== "created" && (alreadyCancelled || !facts.legacySent))
      refuse(
        "not_remote",
        "ShipStation does not hold this shipment. Cancel it normally.",
      );
    if (job)
      await setJobState(ctx, job._id, {
        kind: "withdrawn",
        at: Date.now(),
        note: `Voided in ShipStation: ${note}`,
      });
    if (alreadyCancelled) {
      await ctx.db.patch(order._id, { exception: undefined });
    } else {
      await releaseAndClose(ctx, order, args.actor.userId);
    }
    await refreshOrder(ctx, order._id);
    return { kind: "cancelled" as const };
  },
});

/** Staff record that the parcel left. This is the only path that consumes reserved stock. */
export const markDispatched = internalMutation({
  args: { actor: actorV, orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) refuse("not_found", "Order not found.");
    if (order.status === "shipped")
      return { kind: "already_dispatched" as const };
    if (order.status === "cancelled")
      refuse("cancelled", "A cancelled order cannot be dispatched.");
    if (!isReleasedForFulfillment(order))
      refuse("unpaid", "Only paid or Net 30 terms orders can be dispatched.");
    const { lines, job, shipments } = await loadOrderFacts(ctx, order);
    if (job?.state.kind === "sending" || job?.state.kind === "unknown") {
      refuse(
        "shipstation_in_flight",
        "The ShipStation send has no outcome yet. Check again before dispatching.",
      );
    }
    const short = lines.filter((line) => lineQuantities(line).unmet > 0);
    if (short.length > 0)
      refuse("not_reserved", "Some units are still waiting on stock.");
    if (order.exception?.kind === "needs_shipstation_void")
      refuse(order.exception.kind, order.exception.message);
    const consumed: Array<{ skuId: Id<"skus">; qtyDiff: number }> = [];
    for (const line of lines) {
      const { reserved } = lineQuantities(line);
      if (reserved <= 0) continue;
      await moveStock(ctx, {
        skuId: line.skuId,
        effect: { kind: "consume", quantity: reserved },
        cause: { orderId: order._id, actorId: args.actor.userId },
      });
      consumed.push({ skuId: line.skuId, qtyDiff: -reserved });
    }
    const now = Date.now();
    await ctx.db.patch(order._id, {
      status: "shipped",
      dispatchedAt: now,
      dispatchedBy: args.actor.userId,
    });
    if (job && job.state.kind !== "created")
      await setJobState(ctx, job._id, {
        kind: "withdrawn",
        at: now,
        note: "Dispatched without ShipStation.",
      });
    await enqueueStockJob(ctx, {
      source: { kind: "dispatch", orderId: order._id },
      note: `THS WMS dispatch of order ${order.externalOrderId}`,
      lines: consumed,
    });
    await refreshOrder(ctx, order._id);
    const storefront = await ctx.db.get(order.storefrontId);
    if (
      storefront?.webhookEnabled &&
      storefront.webhookUrl &&
      storefront.webhookSecret
    ) {
      const existingDelivery = await ctx.db
        .query("clientWebhookDeliveries")
        .withIndex("by_order_event", (q) =>
          q.eq("orderId", order._id).eq("event", "order.shipped"),
        )
        .unique();
      if (!existingDelivery) {
        const activeShipments = shipments
          .filter((shipment) => !shipment.voided && shipment.state !== "voided")
          .map((shipment) => ({
            carrierCode: shipment.carrierCode ?? null,
            trackingNumber: shipment.trackingNumber ?? null,
            shipDate: shipment.shipDate ?? null,
          }));
        const payload = JSON.stringify({
          event: "order.shipped",
          storefrontSlug: storefront.slug,
          externalOrderId: order.externalOrderId,
          orderId: order._id,
          dispatchedAt: now,
          shipments: activeShipments,
        });
        const deliveryId = await ctx.db.insert("clientWebhookDeliveries", {
          storefrontId: storefront._id,
          orderId: order._id,
          event: "order.shipped",
          url: storefront.webhookUrl,
          payload,
          state: "pending",
          attempts: 0,
          createdAt: now,
          updatedAt: now,
        });
        await ctx.scheduler.runAfter(0, internal.clientApi.deliverWebhook, {
          deliveryId,
        });
      }
    }
    return { kind: "dispatched" as const };
  },
});

async function issuedInvoice(ctx: QueryCtx, orderId: Id<"fulfillmentOrders">) {
  const invoices = await ctx.db
    .query("customerInvoices")
    .withIndex("by_order", (q) => q.eq("orderId", orderId))
    .collect();
  return invoices.find((invoice) => invoice.status === "issued") ?? null;
}

const orderRow = async (
  ctx: Parameters<typeof loadOrderFacts>[0],
  order: Doc<"fulfillmentOrders">,
) => {
  const storefront = await ctx.db.get(order.storefrontId);
  const loaded = await loadOrderFacts(ctx, order);
  return {
    _id: order._id,
    _creationTime: order._creationTime,
    externalOrderId: order.externalOrderId,
    storefrontName: storefront?.name ?? "Unknown storefront",
    shipToName: order.shipToName,
    shipToCity: order.shipToCity,
    shipToState: order.shipToState,
    channel: order.channel ?? null,
    paymentStatus: order.paymentStatus ?? "unpaid",
    paymentTerms: order.paymentTerms ?? null,
    invoiceNumber: (await issuedInvoice(ctx, order._id))?.invoiceNumber ?? null,
    status: order.status,
    wholesaleTotal: order.wholesaleTotal,
    units: loaded.lines.reduce((sum, line) => sum + line.quantity, 0),
    unmet: loaded.facts.lines.reduce((sum, line) => sum + line.unmet, 0),
    queue: loaded.view.queue,
    exception: loaded.view.exception,
    shipstation:
      loaded.job?.state.kind ?? (loaded.facts.legacySent ? "created" : null),
  };
};

export const ordersPage = staffQuery({
  args: {
    queue: v.optional(orderQueueV),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const page = args.queue
      ? await ctx.db
          .query("fulfillmentOrders")
          .withIndex("by_queue", (q) => q.eq("queue", args.queue))
          .order("desc")
          .paginate(args.paginationOpts)
      : await ctx.db
          .query("fulfillmentOrders")
          .order("desc")
          .paginate(args.paginationOpts);
    return {
      ...page,
      page: await Promise.all(page.page.map((order) => orderRow(ctx, order))),
    };
  },
});

export const orderDetail = staffQuery({
  args: { orderId: v.id("fulfillmentOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) return null;
    const storefront = await ctx.db.get(order.storefrontId);
    const loaded = await loadOrderFacts(ctx, order);
    const storefrontOrder = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_fulfillment_order", (q) => q.eq("fulfillmentOrderId", order._id))
      .first();
    const invoice = await issuedInvoice(ctx, order._id);
    return {
      order,
      storefrontName: storefront?.name ?? "Unknown storefront",
      storefrontOrderNumber: storefrontOrder?.orderNumber ?? null,
      paymentMethodTitle: storefrontOrder?.paymentMethodTitle ?? null,
      eligibility: storefrontOrder?.eligibility ?? null,
      invoice: invoice?.invoiceNumber
        ? {
            number: invoice.invoiceNumber,
            issuedAt: invoice.issuedAt ?? null,
            total: invoice.total,
            dueDay: invoice.dueDay ?? order.paymentTerms?.dueDay ?? null,
          }
        : null,
      lines: loaded.lines.map((line, index) => ({
        ...line,
        ...lineQuantities(line),
        sku: loaded.skus[index]?.sku ?? "unknown",
        title: loaded.skus[index]?.title ?? "Unknown SKU",
        weightOz: loaded.skus[index]?.weightOz ?? null,
        qboItemId: loaded.skus[index]?.qboItemId ?? null,
        task:
          loaded.tasks.find(
            (task) => task.lineId === line._id && task.status !== "cancelled",
          ) ?? null,
      })),
      shipments: loaded.shipments,
      job: loaded.job,
      legacySent: loaded.facts.legacySent,
      view: loaded.view,
    };
  },
});

export const heldCheckoutsPage = staffQuery({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_queue", (q) => q.eq("queue", "held"))
      .order("desc")
      .paginate(args.paginationOpts);
    return {
      ...page,
      page: page.page.map((order) => ({
        _id: order._id,
        orderNumber: order.orderNumber,
        squarePaymentId: order.squarePaymentId ?? null,
        email: order.email,
        total: order.total,
        status: order.status,
        createdAt: order.createdAt,
        hold: order.fulfillmentHold ?? null,
        lines: order.lineItems.map((line) => ({
          sku: line.sku,
          title: line.title,
          quantity: line.quantity,
        })),
      })),
    };
  },
});
