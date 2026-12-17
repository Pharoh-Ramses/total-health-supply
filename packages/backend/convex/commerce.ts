import { v } from "convex/values";

import type { MutationCtx, QueryCtx } from "./_generated/server";
import { shopperMutation, shopperQuery, type Shopper } from "./lib/access";
import type { Doc, Id } from "./_generated/dataModel";
import { linksFor } from "./clients";
import { isStaffEmail, membershipsOf, shopperPrice, termsOf, type ClientMembership } from "./lib/clients";
import { businessDay, isCurrent, licensesOf } from "./lib/licenses";
import { buyerRx, paymentPlan, paymentPlanV } from "./lib/payment";
import { checkoutTerms, checkoutTermsV } from "./lib/terms";
import { clientTermsLedger } from "./lib/termsLedger";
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
  canClaimHistory: v.optional(v.boolean()),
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

async function thsStorefront(ctx: QueryCtx | MutationCtx) {
  return await ctx.db
    .query("storefronts")
    .withIndex("by_slug", (q) => q.eq("slug", THS_STOREFRONT_SLUG))
    .unique();
}

export async function thsAccount(ctx: QueryCtx & { shopper: Shopper }) {
  const storefront = await thsStorefront(ctx);
  if (!storefront) return null;
  const customer = await ctx.db
    .query("storefrontCustomers")
    .withIndex("by_storefront_clerk", (q) =>
      q.eq("storefrontId", storefront._id).eq("clerkUserId", ctx.shopper.clerkUserId),
    )
    .unique();
  return { storefront, customer };
}

/**
 * The clients the shopper orders for, most recently linked first, then the
 * order-history client. Only a verified email proves a link; an unverified
 * one can still be removed from its history client.
 */
export async function shopperMemberships(
  ctx: QueryCtx | MutationCtx,
  shopper: Shopper,
  customer: Doc<"storefrontCustomers"> | null,
): Promise<ClientMembership<Id<"clients">>[]> {
  const email = shopper.verifiedEmail ?? customer?.email.trim().toLowerCase() ?? "";
  const rows = email === "" ? [] : await linksFor(ctx, email);
  const links = shopper.verifiedEmail ? rows : rows.filter((row) => row.status.kind !== "linked");
  return membershipsOf({ email, historyClientId: customer?.clientId }, links);
}

/** The shopper's client until the shop asks which one they order for. */
export async function shopperClientId(
  ctx: QueryCtx | MutationCtx,
  shopper: Shopper,
  customer: Doc<"storefrontCustomers"> | null,
): Promise<Id<"clients"> | null> {
  return (await shopperMemberships(ctx, shopper, customer))[0]?.clientId ?? null;
}

export const getCustomer = shopperQuery({
  args: {},
  returns: v.union(customerValidator, v.null()),
  handler: async (ctx) => {
    const found = await thsAccount(ctx);
    if (!found?.customer) return null;
    const customer = publicCustomer(found.customer);
    const history = await claimableHistory(ctx, found.storefront._id, ctx.shopper, found.customer);
    return history ? { ...customer, canClaimHistory: true } : customer;
  },
});

/** The signed-in shopper's client and the prices it pays below THS retail. Null unless the client holds an approved membership. */
export const negotiatedPrices = shopperQuery({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      client: v.object({ name: v.string() }),
      prices: v.array(v.object({ skuId: v.id("skus"), unitPrice: v.number(), retailPrice: v.number() })),
    }),
  ),
  handler: async (ctx) => {
    const found = await thsAccount(ctx);
    if (!found) return null;
    const clientId = await shopperClientId(ctx, ctx.shopper, found.customer);
    const client = clientId ? await ctx.db.get(clientId) : null;
    if (!client || client.membership?.status !== "approved") return null;

    const rows = await ctx.db
      .query("clientPrices")
      .withIndex("by_client", (q) => q.eq("clientId", client._id))
      .collect();
    const prices = [];
    for (const row of rows) {
      const listing = await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) => q.eq("storefrontId", found.storefront._id).eq("skuId", row.skuId))
        .unique();
      const price = shopperPrice(termsOf(row), listing);
      if (price) prices.push({ skuId: row.skuId, ...price });
    }
    return { client: { name: client.name }, prices };
  },
});

/**
 * How the shopper's cart pays when shipped to `shipToState`, and which lines
 * they may not order. A null state asks about any approved state, before the
 * shopper picks one. Checkout reads this; both payment paths enforce it.
 */
export const checkoutPlan = shopperQuery({
  args: { skuIds: v.array(v.id("skus")), shipToState: v.union(v.string(), v.null()) },
  returns: v.object({
    plan: paymentPlanV,
    approvedStates: v.array(v.string()),
    terms: v.union(v.null(), checkoutTermsV),
  }),
  handler: async (ctx, args) => {
    const found = await thsAccount(ctx);
    const clientId = await shopperClientId(ctx, ctx.shopper, found?.customer ?? null);
    const client = clientId ? await ctx.db.get(clientId) : null;
    const lines = [];
    for (const skuId of args.skuIds) {
      const sku = await ctx.db.get(skuId);
      lines.push({ skuId, class: sku?.distributionClass ?? ("unclassified" as const) });
    }
    const today = businessDay(Date.now());
    const approvedStates =
      client?.membership?.status === "approved"
        ? licensesOf(client).flatMap((license) => (isCurrent(license, today) ? [license.state] : []))
        : [];
    const ledger =
      client?.creditTerms && client.creditTerms.status !== "revoked"
        ? await clientTermsLedger(ctx, client._id, today)
        : { unpaidCents: 0, pastDueCount: 0 };
    return {
      plan: paymentPlan(lines, buyerRx(client, args.shipToState, today)),
      approvedStates,
      terms: checkoutTerms({
        membershipApproved: client?.membership?.status === "approved",
        creditTerms: client?.creditTerms,
        unpaidCents: ledger.unpaidCents,
        pastDueCount: ledger.pastDueCount,
      }),
    };
  },
});

/**
 * Whether the shopper's client has Rx approval in any state. The shop shows a
 * provider-only price and Add to cart only when this is approved.
 */
export const rxAccess = shopperQuery({
  args: {},
  returns: v.union(
    v.object({ kind: v.literal("approved") }),
    v.object({
      kind: v.literal("denied"),
      reason: v.union(v.literal("no_license"), v.literal("not_approved"), v.literal("expired"), v.literal("other_state")),
    }),
  ),
  handler: async (ctx) => {
    const found = await thsAccount(ctx);
    const clientId = await shopperClientId(ctx, ctx.shopper, found?.customer ?? null);
    const client = clientId ? await ctx.db.get(clientId) : null;
    const access = buyerRx(client, null, businessDay(Date.now()));
    return access.kind === "approved" ? { kind: "approved" as const } : access;
  },
});

type CustomerFields = { email: string; firstName?: string; lastName?: string };

async function claimableHistory(
  ctx: QueryCtx,
  storefrontId: Id<"storefronts">,
  shopper: Shopper,
  current: Doc<"storefrontCustomers"> | null,
) {
  const { verifiedEmail: email, clerkUserId } = shopper;
  if (!email || isStaffEmail(email)) return null;
  if (current && (
    current.clerkUserId !== clerkUserId || current.email !== email ||
    current.wooCommerceId !== undefined || current.clientId || current.billing || current.shipping ||
    current.ordersCount !== 0 || current.totalSpent !== 0
  )) return null;

  const matches = await ctx.db.query("storefrontCustomers")
    .withIndex("by_email", q => q.eq("email", email))
    .filter(q => q.eq(q.field("storefrontId"), storefrontId))
    .take(3);
  const candidates = matches.filter(row => row._id !== current?._id);
  const [history] = candidates;
  if (candidates.length !== 1 || history.clerkUserId !== undefined) return null;

  if (current) {
    const [order, schedule, attachedSchedule] = await Promise.all([
      ctx.db.query("storefrontOrders").withIndex("by_customer", q => q.eq("customerId", current._id)).first(),
      ctx.db.query("routinePurchases").withIndex("by_owner", q => q.eq("ownerClerkUserId", clerkUserId)).first(),
      ctx.db.query("routinePurchases").withIndex("by_customer", q => q.eq("customerId", current._id)).first(),
    ]);
    if (order || schedule || attachedSchedule) return null;
  }

  const links = await linksFor(ctx, email);
  if (links.some(link => link.clientId !== history.clientId || link.status.kind !== "linked")) return null;
  const orders = ctx.db.query("storefrontOrders").withIndex("by_customer", q => q.eq("customerId", history._id));
  let hasOrder = false;
  for await (const order of orders) {
    if (
      order.storefrontId !== storefrontId || order.clerkUserId !== undefined ||
      order.source !== "woocommerce" || order.email.trim().toLowerCase() !== email ||
      (order.woo?.customerWooId !== undefined && order.woo.customerWooId !== history.wooCommerceId) ||
      (order.clientId !== undefined && order.clientId !== history.clientId)
    ) return null;
    hasOrder = true;
  }
  return hasOrder ? history : null;
}

/**
 * The shopper's THS customer row, created or claimed. A returning Woo buyer's
 * row is claimed by verified email when no sign-in holds it yet. A key absent
 * from `fields` keeps the stored value; a key set to undefined clears it.
 */
export async function ensureThsCustomer(
  ctx: MutationCtx,
  shopper: Shopper,
  fields: CustomerFields,
): Promise<Doc<"storefrontCustomers">> {
  const storefront = await requireThsStorefront(ctx);
  const { clerkUserId, verifiedEmail } = shopper;
  const current = await ctx.db
    .query("storefrontCustomers")
    .withIndex("by_storefront_clerk", (q) =>
      q.eq("storefrontId", storefront._id).eq("clerkUserId", clerkUserId),
    )
    .unique();
  const history = verifiedEmail === fields.email
    ? await claimableHistory(ctx, storefront._id, shopper, current)
    : null;
  if (history && current) await ctx.db.delete(current._id);
  const existing = history ?? current;

  let saved: Doc<"storefrontCustomers">;
  if (existing) {
    await ctx.db.patch(existing._id, {
      clerkUserId,
      ...fields,
      ...(history && {
        firstName: fields.firstName ?? current?.firstName ?? history.firstName,
        lastName: fields.lastName ?? current?.lastName ?? history.lastName,
      }),
    });
    const updated = await ctx.db.get(existing._id);
    if (!updated) throw new Error("Customer not found.");
    saved = updated;
  } else {
    const id = await ctx.db.insert("storefrontCustomers", {
      storefrontId: storefront._id,
      clerkUserId,
      ordersCount: 0,
      totalSpent: 0,
      ...fields,
    });
    const created = await ctx.db.get(id);
    if (!created) throw new Error("Unable to create customer.");
    saved = created;
  }
  return saved;
}

export const ensureCustomer = shopperMutation({
  args: {
    email: v.string(),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
  },
  returns: customerValidator,
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    if (!email) throw new Error("Email is required.");
    const saved = await ensureThsCustomer(ctx, ctx.shopper, {
      email,
      ...(args.firstName !== undefined && { firstName: args.firstName.trim() || undefined }),
      ...(args.lastName !== undefined && { lastName: args.lastName.trim() || undefined }),
    });
    return publicCustomer(saved);
  },
});

export const saveAddresses = shopperMutation({
  args: {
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
          .eq("clerkUserId", ctx.shopper.clerkUserId),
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

export const listOrders = shopperQuery({
  args: {
    limit: v.optional(v.number()),
  },
  returns: v.array(orderValidator),
  handler: async (ctx, args) => {
    const orders = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_clerk", (q) => q.eq("clerkUserId", ctx.shopper.clerkUserId))
      .collect();
    const sorted = orders.sort((a, b) => b.createdAt - a.createdAt);
    const limit = args.limit ?? sorted.length;
    return sorted.slice(0, limit).map(publicOrder);
  },
});

export const getOrder = shopperQuery({
  args: {
    orderId: v.id("storefrontOrders"),
  },
  returns: v.union(orderValidator, v.null()),
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (!order || order.clerkUserId !== ctx.shopper.clerkUserId) {
      return null;
    }
    return publicOrder(order);
  },
});
