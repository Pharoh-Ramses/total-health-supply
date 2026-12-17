import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, type MutationCtx } from "./_generated/server";
import { syncOrderClients } from "./clients";
import { staffQuery } from "./lib/access";
import { companyKey } from "./lib/clients";
import { matchSku, writeOrderLines } from "./lib/orderLines";
import { countsAsSale, describeOrderStatus, KNOWN_ORDER_STATUSES } from "./lib/orderStatus";
import { sameValue } from "./lib/sameValue";
import { fetchOrder, fetchOrderPage, wooConfigFromEnv, wooOrderV, type WooOrder } from "./lib/woo";
import { ths } from "./skus";
import { recordPage } from "./syncs";

const SOURCE = "woocommerce";
const STATUS_ORDER = new Map<string, number>(KNOWN_ORDER_STATUSES.map((status, index) => [status, index]));
const statusV = v.union(v.literal("any"), v.literal("trash"));

/**
 * One page of WooCommerce orders per call, then the next call is scheduled.
 * Every run reads live orders, then the trash. A changes run reads what was
 * modified since the last success.
 */
export const step = internalAction({
  args: {
    runId: v.string(),
    status: statusV,
    page: v.number(),
    modifiedAfter: v.union(v.number(), v.null()),
  },
  handler: async (ctx, args) => {
    const fail = (message: string) =>
      ctx.runMutation(internal.syncs.finish, { source: "wooOrders", runId: args.runId, outcome: "failed", message });
    if ((await ctx.runQuery(internal.syncs.current, { source: "wooOrders", runId: args.runId })) === null) return;
    const config = wooConfigFromEnv(process.env);
    if (config === null) {
      await fail("Set WOO_STORE_URL, WOO_CONSUMER_KEY, and WOO_CONSUMER_SECRET on this Convex deployment.");
      return;
    }
    let orders: WooOrder[];
    let totalPages: number;
    try {
      const fetched = await fetchOrderPage(config, args);
      orders = fetched.orders;
      totalPages = fetched.totalPages;
      if (fetched.malformed > 0) console.warn(`[woo orders] page ${args.page} skipped ${fetched.malformed} unreadable orders`);
    } catch (error) {
      await fail(error instanceof Error ? error.message : "WooCommerce read failed.");
      return;
    }
    try {
      const applied = await ctx.runMutation(internal.wooOrders.applyPage, { runId: args.runId, orders });
      if (!applied) return;
      if (args.page < totalPages) {
        await ctx.scheduler.runAfter(0, internal.wooOrders.step, { ...args, page: args.page + 1 });
      } else if (args.status === "any") {
        await ctx.scheduler.runAfter(0, internal.wooOrders.step, { ...args, status: "trash", page: 1 });
      } else {
        await ctx.runMutation(internal.syncs.finish, { source: "wooOrders", runId: args.runId, outcome: "ok" });
      }
    } catch (error) {
      await fail(`Saving page ${args.page} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  },
});

export const applyPage = internalMutation({
  args: { runId: v.string(), orders: v.array(wooOrderV) },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("integrationSyncs")
      .withIndex("by_source", (q) => q.eq("source", "wooOrders"))
      .unique();
    if (row?.run?.id !== args.runId) return false;
    return await recordPage(ctx, "wooOrders", args.runId, await applyOrders(ctx, args.orders));
  },
});

/** Applies one webhook's order outside any run, and records when it arrived. */
export const applyEvent = internalMutation({
  args: { orders: v.array(wooOrderV), trashed: v.array(v.number()) },
  handler: async (ctx, args) => {
    await applyOrders(ctx, args.orders);
    for (const wooId of args.trashed) await trash(ctx, wooId);
    const row = await ctx.db
      .query("integrationSyncs")
      .withIndex("by_source", (q) => q.eq("source", "wooOrders"))
      .unique();
    if (row) await ctx.db.patch(row._id, { lastEventAt: Date.now() });
    else await ctx.db.insert("integrationSyncs", { source: "wooOrders", run: null, lastEventAt: Date.now() });
    return null;
  },
});

/**
 * One verified order webhook delivery. Deleting an order in WooCommerce marks
 * it trash here and keeps its rows. Every other topic re-reads the order. A
 * failure here waits for the next scheduled run.
 */
export const handleEvent = internalAction({
  args: { topic: v.string(), body: v.string() },
  handler: async (ctx, args) => {
    try {
      const raw: unknown = JSON.parse(args.body);
      if (typeof raw !== "object" || raw === null || !("id" in raw) || typeof raw.id !== "number") return;
      if (args.topic === "order.deleted") {
        await ctx.runMutation(internal.wooOrders.applyEvent, { orders: [], trashed: [raw.id] });
        return;
      }
      const config = wooConfigFromEnv(process.env);
      if (config === null) throw new Error("WooCommerce keys are not set.");
      const order = await fetchOrder(config, raw.id);
      if (order === null) throw new Error(`WooCommerce sent order ${raw.id} in a shape this app could not read.`);
      await ctx.runMutation(internal.wooOrders.applyEvent, { orders: [order], trashed: [] });
    } catch (error) {
      console.error(`[woo orders] webhook ${args.topic} failed: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  },
});

/**
 * Upserts each order by its Woo id and replaces its lines, then recomputes
 * every customer and client the page touched. Imported orders never reach
 * fulfillment, stock, or the staff queues.
 */
async function applyOrders(ctx: MutationCtx, orders: WooOrder[]) {
  const tally = { processed: orders.length, created: 0, updated: 0 };
  if (orders.length === 0) return tally;
  const site = await ths(ctx);
  if (!site) throw new Error("The THS storefront is not configured.");
  const touched = new Set<Id<"storefrontCustomers">>();
  const saved: Id<"storefrontOrders">[] = [];
  for (const order of orders) {
    const result = await upsertOrder(ctx, site.storefront._id, order);
    if (result.outcome !== "unchanged") tally[result.outcome] += 1;
    for (const customerId of result.customers) touched.add(customerId);
    saved.push(result.orderId);
  }
  for (const customerId of touched) await refreshCustomer(ctx, customerId);
  await syncOrderClients(ctx, saved);
  return tally;
}

async function upsertOrder(ctx: MutationCtx, storefrontId: Id<"storefronts">, order: WooOrder) {
  const existing = await ctx.db
    .query("storefrontOrders")
    .withIndex("by_woo_commerce_id", (q) => q.eq("wooCommerceId", order.wooCommerceId))
    .first();
  const customerId = await customerFor(ctx, storefrontId, order, existing);
  const skus = await Promise.all(
    order.lines.map((line) => matchSku(ctx, { wooIds: [line.variationId, line.productId], sku: line.sku })),
  );
  const fields = {
    storefrontId,
    customerId,
    orderNumber: order.number,
    status: order.status,
    email: order.email,
    total: order.total,
    currency: order.currency,
    billing: order.billing,
    shipping: order.shipping,
    lineItems: order.lines.map((line, index) => ({
      sku: line.sku,
      title: line.title,
      slug: skus[index]?.slug ?? "",
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      purchaseType: "one_time" as const,
    })),
    createdAt: order.createdAt,
    paymentMethodTitle: order.paymentMethodTitle ?? undefined,
    source: SOURCE,
    wooCommerceId: order.wooCommerceId,
    queue: "accepted" as const,
    woo: {
      modifiedAt: order.modifiedAt,
      paidAt: order.paidAt ?? undefined,
      completedAt: order.completedAt ?? undefined,
      customerWooId: order.customerWooId > 0 ? order.customerWooId : undefined,
      discountTotal: order.discountTotal,
      shippingTotal: order.shippingTotal,
      taxTotal: order.taxTotal,
      refundTotal: order.refundTotal,
      customerNote: order.customerNote ?? undefined,
    },
    searchText: [order.number, order.email, order.billing.firstName, order.billing.lastName, order.billing.company]
      .filter(Boolean)
      .join(" "),
  };
  let outcome: "created" | "updated" | "unchanged" = "unchanged";
  let orderId: Id<"storefrontOrders">;
  if (existing) {
    orderId = existing._id;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(fields)) {
      if (!sameValue(existing[key as keyof Doc<"storefrontOrders">], value)) patch[key] = value;
    }
    if (Object.keys(patch).length > 0) {
      await ctx.db.patch(orderId, patch);
      outcome = "updated";
    }
  } else {
    orderId = await ctx.db.insert("storefrontOrders", fields);
    outcome = "created";
  }
  const saved = await ctx.db.get(orderId);
  if (!saved) throw new Error("Storefront order vanished.");
  const linesChanged = await writeOrderLines(
    ctx,
    saved,
    order.lines.map((line, index) => ({
      ...(skus[index] ? { skuId: skus[index]._id } : {}),
      sku: line.sku,
      title: line.title,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
    })),
  );
  if (linesChanged && outcome === "unchanged") outcome = "updated";
  const customers = existing && existing.customerId !== customerId ? [existing.customerId, customerId] : [customerId];
  return { outcome, customers, orderId };
}

/**
 * A registered Woo customer matches by Woo customer id, a guest by email on
 * the THS storefront. A guest without an email keeps the customer its order
 * already has.
 */
async function customerFor(
  ctx: MutationCtx,
  storefrontId: Id<"storefronts">,
  order: WooOrder,
  existing: Doc<"storefrontOrders"> | null,
): Promise<Id<"storefrontCustomers">> {
  const wooId = order.customerWooId > 0 ? order.customerWooId : undefined;
  if (wooId !== undefined) {
    const byWoo = await ctx.db
      .query("storefrontCustomers")
      .withIndex("by_storefront_woo", (q) => q.eq("storefrontId", storefrontId).eq("wooCommerceId", wooId))
      .first();
    if (byWoo) return byWoo._id;
  }
  if (order.email !== "") {
    if (existing && existing.email === order.email && wooId === undefined) return existing.customerId;
    const matches = await ctx.db
      .query("storefrontCustomers")
      .withIndex("by_email", (q) => q.eq("email", order.email))
      .filter((q) => q.eq(q.field("storefrontId"), storefrontId))
      .collect();
    const eligible: Doc<"storefrontCustomers">[] = [];
    for (const customer of matches) {
      if (wooId !== undefined && customer.wooCommerceId !== undefined) continue;
      if (customer.clerkUserId !== undefined) {
        const previous = await ctx.db.query("storefrontOrders")
          .withIndex("by_customer", q => q.eq("customerId", customer._id))
          .filter(q => q.and(q.eq(q.field("source"), SOURCE), q.eq(q.field("email"), order.email)))
          .first();
        if (!previous || companyKey(previous.billing.company) !== companyKey(order.billing.company)) continue;
      }
      eligible.push(customer);
    }
    const guests = eligible.filter(customer => customer.wooCommerceId === undefined && customer.clerkUserId === undefined);
    const byEmail = eligible.length === 1 ? eligible[0] : guests.length === 1 ? guests[0] : undefined;
    if (byEmail) {
      if (wooId !== undefined && byEmail.wooCommerceId === undefined) await ctx.db.patch(byEmail._id, { wooCommerceId: wooId });
      return byEmail._id;
    }
  } else if (existing) {
    return existing.customerId;
  }
  return await ctx.db.insert("storefrontCustomers", {
    storefrontId,
    email: order.email,
    ...(order.billing.firstName ? { firstName: order.billing.firstName } : {}),
    ...(order.billing.lastName ? { lastName: order.billing.lastName } : {}),
    billing: order.billing,
    shipping: order.shipping,
    ordersCount: 0,
    totalSpent: 0,
    ...(wooId !== undefined ? { wooCommerceId: wooId } : {}),
  });
}

/**
 * Derives a customer's order count and spend from their orders that count as
 * sales, net of refunds, so a rerun never counts twice. A customer who never
 * signed in takes their name and addresses from their newest Woo order.
 */
async function refreshCustomer(ctx: MutationCtx, customerId: Id<"storefrontCustomers">) {
  const customer = await ctx.db.get(customerId);
  if (!customer) return;
  const orders = await ctx.db
    .query("storefrontOrders")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .collect();
  const sales = orders.filter((order) => countsAsSale(order.status));
  const wanted: Partial<Doc<"storefrontCustomers">> = {
    ordersCount: sales.length,
    totalSpent: Math.round(sales.reduce((sum, order) => sum + order.total - (order.woo?.refundTotal ?? 0), 0) * 100) / 100,
  };
  const newest = orders
    .filter((order) => order.source === SOURCE)
    .reduce<Doc<"storefrontOrders"> | null>((best, order) => (best === null || order.createdAt > best.createdAt ? order : best), null);
  if (customer.clerkUserId === undefined && newest) {
    wanted.firstName = newest.billing.firstName || customer.firstName;
    wanted.lastName = newest.billing.lastName || customer.lastName;
    wanted.billing = newest.billing;
    wanted.shipping = newest.shipping;
  }
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(wanted)) {
    if (!sameValue(customer[key as keyof Doc<"storefrontCustomers">], value)) patch[key] = value;
  }
  if (Object.keys(patch).length > 0) await ctx.db.patch(customerId, patch);
}

async function trash(ctx: MutationCtx, wooId: number) {
  const order = await ctx.db
    .query("storefrontOrders")
    .withIndex("by_woo_commerce_id", (q) => q.eq("wooCommerceId", wooId))
    .first();
  if (!order || order.status === "trash") return;
  await ctx.db.patch(order._id, { status: "trash" });
  const lines = await ctx.db
    .query("storefrontOrderLines")
    .withIndex("by_order", (q) => q.eq("orderId", order._id))
    .collect();
  for (const line of lines) await ctx.db.patch(line._id, { status: "trash" });
  await refreshCustomer(ctx, order.customerId);
  await syncOrderClients(ctx, [order._id]);
}

/** Where a storefront order came from. Square checkout rows predate the `source` field. */
export function orderSource(order: Doc<"storefrontOrders">): string {
  return order.source ?? (order.squarePaymentId ? "square" : "storefront");
}

export function customerName(order: Doc<"storefrontOrders">): string {
  const name = `${order.billing.firstName} ${order.billing.lastName}`.trim();
  return name || order.billing.company || order.email;
}

function orderRow(order: Doc<"storefrontOrders">) {
  return {
    _id: order._id,
    wooCommerceId: order.wooCommerceId ?? null,
    number: order.orderNumber,
    createdAt: order.createdAt,
    customerName: customerName(order),
    email: order.email,
    lineCount: order.lineItems.length,
    units: order.lineItems.reduce((sum, line) => sum + line.quantity, 0),
    total: order.total,
    currency: order.currency,
    status: describeOrderStatus(order.status),
  };
}
export type WooOrderRow = ReturnType<typeof orderRow>;

/**
 * WooCommerce orders, newest first. A search matches order number, email,
 * and customer name, and returns the best matches first instead.
 */
export const page = staffQuery({
  args: {
    status: v.optional(v.string()),
    search: v.optional(v.string()),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const search = args.search?.trim() ?? "";
    const status = args.status;
    const orders = ctx.db.query("storefrontOrders");
    const result =
      search !== ""
        ? await orders
            .withSearchIndex("search_orders", (q) => {
              const matched = q.search("searchText", search).eq("source", SOURCE);
              return status === undefined ? matched : matched.eq("status", status);
            })
            .paginate(args.paginationOpts)
        : status === undefined
          ? await orders
              .withIndex("by_source_created", (q) => q.eq("source", SOURCE))
              .order("desc")
              .paginate(args.paginationOpts)
          : await orders
              .withIndex("by_source_status_created", (q) => q.eq("source", SOURCE).eq("status", status))
              .order("desc")
              .paginate(args.paginationOpts);
    return { ...result, page: result.page.map(orderRow) };
  },
});

/** Order count per status for the filter tabs, known statuses in display order, then any others. */
export const statusCounts = staffQuery({
  args: {},
  handler: async (ctx) => {
    const counts = new Map<string, number>();
    let total = 0;
    for await (const order of ctx.db.query("storefrontOrders").withIndex("by_source_created", (q) => q.eq("source", SOURCE))) {
      counts.set(order.status, (counts.get(order.status) ?? 0) + 1);
      total += 1;
    }
    const statuses = [...counts]
      .map(([status, count]) => ({ ...describeOrderStatus(status), count }))
      .sort(
        (a, b) =>
          (STATUS_ORDER.get(a.value) ?? STATUS_ORDER.size) - (STATUS_ORDER.get(b.value) ?? STATUS_ORDER.size) ||
          a.value.localeCompare(b.value),
      );
    return { total, statuses };
  },
});

/** One storefront order with its lines, customer, totals, and a WooCommerce admin link when it came from Woo. */
export const detail = staffQuery({
  args: { orderId: v.id("storefrontOrders") },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order) return null;
    const [rows, customer] = await Promise.all([
      ctx.db
        .query("storefrontOrderLines")
        .withIndex("by_order", (q) => q.eq("orderId", order._id))
        .collect(),
      ctx.db.get(order.customerId),
    ]);
    rows.sort((a, b) => a.position - b.position);
    const lines = await Promise.all(
      rows.map(async (line) => {
        const sku = line.skuId ? await ctx.db.get(line.skuId) : null;
        return {
          _id: line._id,
          skuId: sku?._id ?? null,
          sku: line.sku,
          title: line.title,
          productSlug: sku?.slug ?? null,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          lineTotal: line.lineTotal,
        };
      }),
    );
    const store = process.env.WOO_STORE_URL?.trim().replace(/\/+$/, "");
    return {
      _id: order._id,
      source: orderSource(order),
      wooCommerceId: order.wooCommerceId ?? null,
      number: order.orderNumber,
      createdAt: order.createdAt,
      modifiedAt: order.woo?.modifiedAt ?? null,
      completedAt: order.woo?.completedAt ?? null,
      status: describeOrderStatus(order.status),
      email: order.email,
      customerName: customerName(order),
      customer: customer
        ? {
            _id: customer._id,
            name: `${customer.firstName ?? ""} ${customer.lastName ?? ""}`.trim() || customer.email,
            email: customer.email,
            ordersCount: customer.ordersCount,
            totalSpent: customer.totalSpent,
            wooCommerceId: customer.wooCommerceId ?? null,
          }
        : null,
      billing: order.billing,
      shipping: order.shipping,
      lines,
      totals: {
        currency: order.currency,
        lines: Math.round(lines.reduce((sum, line) => sum + line.lineTotal, 0) * 100) / 100,
        discount: order.woo?.discountTotal ?? 0,
        shipping: order.woo?.shippingTotal ?? 0,
        tax: order.woo?.taxTotal ?? 0,
        refunded: order.woo?.refundTotal ?? 0,
        total: order.total,
      },
      payment: {
        methodTitle: order.paymentMethodTitle ?? (order.squarePaymentId ? "Square" : null),
        paidAt: order.woo?.paidAt ?? null,
      },
      customerNote: order.woo?.customerNote ?? null,
      adminUrl:
        order.wooCommerceId !== undefined && store
          ? `${store}/wp-admin/post.php?post=${order.wooCommerceId}&action=edit`
          : null,
    };
  },
});
