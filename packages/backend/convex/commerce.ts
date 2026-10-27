import { v } from "convex/values";

import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { storefrontAddress, storefrontOrderLine } from "./schema";

const THS_STOREFRONT_SLUG = "ths";

const customerValidator = v.object({
  _id: v.id("storefrontCustomers"),
  storefrontId: v.id("storefronts"),
  clerkUserId: v.optional(v.string()),
  email: v.string(),
  firstName: v.optional(v.string()),
  lastName: v.optional(v.string()),
  billing: v.optional(storefrontAddress),
  shipping: v.optional(storefrontAddress),
  ordersCount: v.number(),
  totalSpent: v.number(),
});

const orderValidator = v.object({
  _id: v.id("storefrontOrders"),
  storefrontId: v.id("storefronts"),
  customerId: v.id("storefrontCustomers"),
  clerkUserId: v.optional(v.string()),
  squarePaymentId: v.optional(v.string()),
  orderNumber: v.string(),
  status: v.string(),
  email: v.string(),
  total: v.number(),
  currency: v.string(),
  environment: v.optional(v.union(v.literal("sandbox"), v.literal("live"))),
  paymentMethodTitle: v.optional(v.string()),
  source: v.optional(v.string()),
  wooCommerceId: v.optional(v.number()),
  receiptUrl: v.optional(v.string()),
  fulfillmentOrderId: v.optional(v.id("fulfillmentOrders")),
  billing: storefrontAddress,
  shipping: storefrontAddress,
  lineItems: v.array(storefrontOrderLine),
  createdAt: v.number(),
});

async function requireThsStorefront(ctx: MutationCtx) {
  const storefront = await ctx.db
    .query("storefronts")
    .withIndex("by_slug", (q) => q.eq("slug", THS_STOREFRONT_SLUG))
    .unique();
  if (!storefront) {
    throw new Error("THS storefront is not configured.");
  }
  return storefront;
}

function publicCustomer(doc: Doc<"storefrontCustomers">) {
  return {
    _id: doc._id,
    storefrontId: doc.storefrontId,
    clerkUserId: doc.clerkUserId,
    email: doc.email,
    firstName: doc.firstName,
    lastName: doc.lastName,
    billing: doc.billing,
    shipping: doc.shipping,
    ordersCount: doc.ordersCount,
    totalSpent: doc.totalSpent,
  };
}

function publicOrder(doc: Doc<"storefrontOrders">) {
  return {
    _id: doc._id,
    storefrontId: doc.storefrontId,
    customerId: doc.customerId,
    clerkUserId: doc.clerkUserId,
    squarePaymentId: doc.squarePaymentId,
    orderNumber: doc.orderNumber,
    status: doc.status,
    email: doc.email,
    total: doc.total,
    currency: doc.currency,
    environment: doc.environment,
    paymentMethodTitle: doc.paymentMethodTitle,
    source: doc.source,
    wooCommerceId: doc.wooCommerceId,
    receiptUrl: doc.receiptUrl,
    fulfillmentOrderId: doc.fulfillmentOrderId,
    billing: doc.billing,
    shipping: doc.shipping,
    lineItems: doc.lineItems,
    createdAt: doc.createdAt,
  };
}

export const getCustomerByClerkUserId = query({
  args: { clerkUserId: v.string() },
  returns: v.union(customerValidator, v.null()),
  handler: async (ctx, args) => {
    const storefront = await ctx.db
      .query("storefronts")
      .withIndex("by_slug", (q) => q.eq("slug", THS_STOREFRONT_SLUG))
      .unique();
    if (!storefront) return null;

    const customer = await ctx.db
      .query("storefrontCustomers")
      .withIndex("by_storefront_clerk", (q) =>
        q.eq("storefrontId", storefront._id).eq("clerkUserId", args.clerkUserId),
      )
      .unique();
    return customer ? publicCustomer(customer) : null;
  },
});

export const ensureCustomer = mutation({
  args: {
    clerkUserId: v.string(),
    email: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
  },
  returns: customerValidator,
  handler: async (ctx, args) => {
    const storefront = await requireThsStorefront(ctx);
    const clerkUserId = args.clerkUserId.trim();
    const email = args.email.trim().toLowerCase();
    if (!clerkUserId) throw new Error("Sign in is required.");
    if (!email) throw new Error("Email is required.");

    const existing = await ctx.db
      .query("storefrontCustomers")
      .withIndex("by_storefront_clerk", (q) =>
        q.eq("storefrontId", storefront._id).eq("clerkUserId", clerkUserId),
      )
      .unique();

    const fields = {
      email,
      firstName: args.firstName?.trim() || undefined,
      lastName: args.lastName?.trim() || undefined,
    };

    if (existing) {
      await ctx.db.patch(existing._id, fields);
      const updated = await ctx.db.get(existing._id);
      if (!updated) throw new Error("Customer not found.");
      return publicCustomer(updated);
    }

    const id = await ctx.db.insert("storefrontCustomers", {
      storefrontId: storefront._id,
      clerkUserId,
      ordersCount: 0,
      totalSpent: 0,
      ...fields,
    });
    const created = await ctx.db.get(id);
    if (!created) throw new Error("Unable to create customer.");
    return publicCustomer(created);
  },
});

export const saveAddresses = mutation({
  args: {
    clerkUserId: v.string(),
    billing: v.optional(storefrontAddress),
    shipping: v.optional(storefrontAddress),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const storefront = await requireThsStorefront(ctx);
    const customer = await ctx.db
      .query("storefrontCustomers")
      .withIndex("by_storefront_clerk", (q) =>
        q
          .eq("storefrontId", storefront._id)
          .eq("clerkUserId", args.clerkUserId),
      )
      .unique();
    if (!customer) throw new Error("Customer not found.");

    await ctx.db.patch(customer._id, {
      billing: args.billing,
      shipping: args.shipping,
    });
    return null;
  },
});

export const recordOrder = mutation({
  args: {
    clerkUserId: v.string(),
    email: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    squarePaymentId: v.string(),
    paymentStatus: v.optional(v.string()),
    total: v.number(),
    environment: v.union(v.literal("sandbox"), v.literal("live")),
    receiptUrl: v.optional(v.string()),
    billing: storefrontAddress,
    shipping: storefrontAddress,
    lineItems: v.array(storefrontOrderLine),
  },
  returns: v.object({
    orderId: v.id("storefrontOrders"),
    orderNumber: v.string(),
    customerId: v.id("storefrontCustomers"),
  }),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_square_payment", (q) =>
        q.eq("squarePaymentId", args.squarePaymentId),
      )
      .unique();
    if (existing) {
      return {
        orderId: existing._id,
        orderNumber: existing.orderNumber,
        customerId: existing.customerId,
      };
    }

    const storefront = await requireThsStorefront(ctx);
    const clerkUserId = args.clerkUserId.trim();
    const email = args.email.trim().toLowerCase();

    let customer = await ctx.db
      .query("storefrontCustomers")
      .withIndex("by_storefront_clerk", (q) =>
        q.eq("storefrontId", storefront._id).eq("clerkUserId", clerkUserId),
      )
      .unique();

    if (!customer) {
      const customerId = await ctx.db.insert("storefrontCustomers", {
        storefrontId: storefront._id,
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

    const suffix = args.squarePaymentId
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(-8)
      .toUpperCase();
    const orderNumber = `SQ-${suffix || Date.now().toString(36).toUpperCase()}`;
    const status =
      args.paymentStatus?.toUpperCase() === "COMPLETED"
        ? "processing"
        : "pending";

    const orderId = await ctx.db.insert("storefrontOrders", {
      storefrontId: storefront._id,
      customerId: customer._id,
      clerkUserId,
      squarePaymentId: args.squarePaymentId,
      orderNumber,
      status,
      email,
      total: args.total,
      currency: "USD",
      environment: args.environment,
      receiptUrl: args.receiptUrl,
      billing: args.billing,
      shipping: args.shipping,
      lineItems: args.lineItems,
      createdAt: Date.now(),
    });

    await ctx.db.patch(customer._id, {
      email,
      firstName: args.firstName?.trim() || customer.firstName,
      lastName: args.lastName?.trim() || customer.lastName,
      billing: args.billing,
      shipping: args.shipping,
      ordersCount: customer.ordersCount + 1,
      totalSpent: Math.round((customer.totalSpent + args.total) * 100) / 100,
    });

    return {
      orderId,
      orderNumber,
      customerId: customer._id,
    };
  },
});

export const attachFulfillment = mutation({
  args: {
    orderId: v.id("storefrontOrders"),
    fulfillmentOrderId: v.id("fulfillmentOrders"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.orderId, {
      fulfillmentOrderId: args.fulfillmentOrderId,
    });
    return null;
  },
});

export const listOrdersForClerkUser = query({
  args: {
    clerkUserId: v.string(),
    limit: v.optional(v.number()),
  },
  returns: v.array(orderValidator),
  handler: async (ctx, args) => {
    const orders = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_clerk", (q) => q.eq("clerkUserId", args.clerkUserId))
      .collect();
    const sorted = orders.sort((a, b) => b.createdAt - a.createdAt);
    const limit = args.limit ?? sorted.length;
    return sorted.slice(0, limit).map(publicOrder);
  },
});

export const getOrderForClerkUser = query({
  args: {
    clerkUserId: v.string(),
    orderId: v.id("storefrontOrders"),
  },
  returns: v.union(orderValidator, v.null()),
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order || order.clerkUserId !== args.clerkUserId) {
      return null;
    }
    return publicOrder(order);
  },
});
