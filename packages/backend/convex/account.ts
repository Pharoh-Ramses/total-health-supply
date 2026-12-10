import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import {
  clientUsers,
  linkEmail,
  linksFor,
  mailbox,
  pendingJoinPractices,
  unlinkEmail,
} from "./clients";
import { shopperClientId, shopperMemberships, thsAccount } from "./commerce";
import { shopperMutation, shopperQuery, type Shopper } from "./lib/access";
import { companyAddressV, shopperPrice, termsOf } from "./lib/clients";
import { businessDay } from "./lib/licenses";
import { orderHistoryFilterV, orderHistoryPage } from "./lib/orderHistory";
import { bankTransferInstructions, INVOICE_METHOD_TITLE, TERMS_METHOD_TITLE } from "./lib/payment";
import { isPastDue } from "./lib/terms";
import { clientTermsActivity } from "./lib/termsLedger";
import { refuse } from "./lib/command";
import { requireMember } from "./members";
import { storefrontAddress, storefrontOrderLine } from "./schema";

const membership = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
);
const summary = {
  _id: v.id("storefrontOrders"),
  orderNumber: v.string(),
  createdAt: v.number(),
  status: v.string(),
  total: v.number(),
  currency: v.string(),
  itemCount: v.number(),
  placedBy: v.object({
    name: v.string(),
    email: v.string(),
    isMe: v.boolean(),
  }),
  invoiceNumber: v.union(v.string(), v.null()),
};
async function scope(ctx: QueryCtx & { shopper: Shopper }) {
  const found = await thsAccount(ctx);
  const clientId = await shopperClientId(
    ctx,
    ctx.shopper,
    found?.customer ?? null,
  );
  return {
    found,
    clientId,
    client: clientId ? await ctx.db.get(clientId) : null,
  };
}
async function invoiceOf(ctx: QueryCtx, order: Doc<"storefrontOrders">) {
  const invoice = order.fulfillmentOrderId
    ? await ctx.db
        .query("customerInvoices")
        .withIndex("by_order", (q) =>
          q.eq("orderId", order.fulfillmentOrderId!),
        )
        .unique()
    : null;
  return invoice?.status === "issued" ? invoice : null;
}
async function summarize(
  ctx: QueryCtx,
  order: Doc<"storefrontOrders">,
  customerId: Doc<"storefrontCustomers">["_id"] | undefined,
) {
  const customer = await ctx.db.get(order.customerId);
  return {
    _id: order._id,
    orderNumber: order.orderNumber,
    createdAt: order.createdAt,
    status: order.status,
    total: order.total,
    currency: order.currency,
    itemCount: order.lineItems.reduce((n, line) => n + line.quantity, 0),
    placedBy: {
      name:
        [customer?.firstName, customer?.lastName].filter(Boolean).join(" ") ||
        order.email,
      email: order.email,
      isMe: order.customerId === customerId,
    },
    invoiceNumber: (await invoiceOf(ctx, order))?.invoiceNumber ?? null,
  };
}
export const portal = shopperQuery({
  args: {},
  returns: v.union(
    v.object({ kind: v.literal("signed_out_of_shop") }),
    v.object({ kind: v.literal("no_client"), email: v.string() }),
    v.object({
      kind: v.literal("join_requested"),
      email: v.string(),
      practices: v.array(
        v.object({
          clientId: v.id("clients"),
          name: v.string(),
          requestedAt: v.number(),
        }),
      ),
    }),
    v.object({
      kind: v.literal("client"),
      client: v.object({
        name: v.string(),
        membership,
        declineReason: v.union(v.string(), v.null()),
        practice: v.union(
          v.null(),
          v.object({
            address: companyAddressV,
            phone: v.string(),
            licenseNumber: v.string(),
            licenseState: v.string(),
          }),
        ),
        canEditPractice: v.boolean(),
      }),
      me: v.object({ email: v.string(), name: v.string() }),
    }),
  ),
  handler: async (ctx) => {
    const { found, client } = await scope(ctx);
    if (!found?.customer) return { kind: "signed_out_of_shop" as const };
    const email = ctx.shopper.verifiedEmail ?? found.customer.email;
    if (!client) {
      const practices = await pendingJoinPractices(ctx, ctx.shopper.verifiedEmail);
      if (practices.length > 0) {
        return { kind: "join_requested" as const, email, practices };
      }
      return { kind: "no_client" as const, email };
    }
    const [member] = await shopperMemberships(ctx, ctx.shopper, found.customer);
    const signup = client.signup;
    return {
      kind: "client" as const,
      client: {
        name: client.name,
        membership: client.membership?.status ?? "pending",
        declineReason:
          client.membership?.status === "declined"
            ? (client.membership.reason ?? null)
            : null,
        canEditPractice: member?.via === "signup",
        practice: signup
          ? {
              address: signup.address,
              phone: signup.phone,
              licenseNumber: signup.licenseNumber,
              licenseState: signup.licenseState,
            }
          : null,
      },
      me: {
        email,
        name:
          [found.customer.firstName, found.customer.lastName]
            .filter(Boolean)
            .join(" ") || email,
      },
    };
  },
});
/**
 * The shopper's own orders, whatever practice they were placed under, plus
 * every order on their current practice. `order` grants the same access.
 */
export const orders = shopperQuery({
  args: {
    paginationOpts: paginationOptsValidator,
    filter: v.optional(orderHistoryFilterV),
  },
  returns: paginationResultValidator(v.object(summary)),
  handler: async (ctx, args) => {
    const { found, clientId } = await scope(ctx);
    if (!found?.customer) return { page: [], isDone: true, continueCursor: "" };
    const customerId = found.customer._id;
    const result = await orderHistoryPage(
      ctx,
      { customerId, clientId },
      args.paginationOpts,
      args.filter,
    );
    return {
      ...result,
      page: await Promise.all(
        result.page.map((row) => summarize(ctx, row, customerId)),
      ),
    };
  },
});
export const order = shopperQuery({
  args: { orderId: v.id("storefrontOrders") },
  returns: v.union(
    v.null(),
    v.object({
      ...summary,
      lineItems: v.array(storefrontOrderLine),
      billing: storefrontAddress,
      shipping: storefrontAddress,
      receiptUrl: v.union(v.string(), v.null()),
      paymentMethodTitle: v.union(v.string(), v.null()),
      source: v.optional(v.string()),
      environment: v.optional(v.union(v.literal("sandbox"), v.literal("live"))),
      paid: v.boolean(),
      /** Set on an order paid by invoice or Net 30 bank transfer. `instructions` is null until the operator sets them. */
      bankTransfer: v.union(
        v.null(),
        v.object({ instructions: v.union(v.string(), v.null()) }),
      ),
      /** Set on an order placed on Net 30 terms. */
      paymentTerms: v.union(
        v.null(),
        v.object({
          kind: v.literal("net_30"),
          netDays: v.number(),
          dueDay: v.string(),
          pastDue: v.boolean(),
        }),
      ),
      invoice: v.object({
        number: v.string(),
        issuedAt: v.union(v.number(), v.null()),
        staffIssued: v.boolean(),
      }),
      client: v.union(v.null(), v.object({ name: v.string() })),
      tracking: v.array(
        v.object({
          carrier: v.union(v.string(), v.null()),
          number: v.union(v.string(), v.null()),
          shippedAt: v.union(v.string(), v.null()),
        }),
      ),
    }),
  ),
  handler: async (ctx, { orderId }) => {
    const { found, clientId } = await scope(ctx);
    const row = await ctx.db.get(orderId);
    if (
      !row ||
      !found?.customer ||
      !(
        row.customerId === found.customer._id ||
        (clientId !== null && row.clientId === clientId)
      )
    )
      return null;
    const invoice = await invoiceOf(ctx, row);
    const fulfillment = row.fulfillmentOrderId
      ? await ctx.db.get(row.fulfillmentOrderId)
      : null;
    const client = row.clientId ? await ctx.db.get(row.clientId) : null;
    const shipments = row.fulfillmentOrderId
      ? await ctx.db
          .query("shipments")
          .withIndex("by_order", (q) =>
            q.eq("orderId", row.fulfillmentOrderId!),
          )
          .collect()
      : [];
    const paid = fulfillment
      ? fulfillment.paymentStatus === "paid"
      : ["processing", "completed", "shipped"].includes(row.status);
    const isTerms =
      row.source === "terms" ||
      row.paymentMethodTitle === TERMS_METHOD_TITLE ||
      fulfillment?.paymentTerms !== undefined;
    const terms = fulfillment?.paymentTerms ?? invoice?.paymentTerms ?? null;
    const today = businessDay(Date.now());
    return {
      ...(await summarize(ctx, row, found.customer._id)),
      lineItems: row.lineItems,
      billing: row.billing,
      shipping: row.shipping,
      receiptUrl: row.receiptUrl ?? null,
      source: row.source,
      environment: row.environment,
      paymentMethodTitle: row.paymentMethodTitle ?? null,
      paid,
      bankTransfer:
        row.paymentMethodTitle === INVOICE_METHOD_TITLE || isTerms
          ? { instructions: bankTransferInstructions() }
          : null,
      paymentTerms: terms
        ? {
            kind: terms.kind,
            netDays: terms.netDays,
            dueDay: terms.dueDay,
            pastDue:
              !paid &&
              fulfillment?.status !== "cancelled" &&
              isPastDue(terms.dueDay, today),
          }
        : null,
      invoice: {
        number: invoice?.invoiceNumber ?? row.orderNumber,
        issuedAt: invoice?.issuedAt ?? null,
        staffIssued: invoice !== null,
      },
      client: client ? { name: client.name } : null,
      tracking: shipments
        .filter((s) => !s.voided && s.state !== "voided")
        .map((s) => ({
          carrier: s.carrierCode ?? null,
          number: s.trackingNumber ?? null,
          shippedAt: s.shipDate ?? null,
        })),
    };
  },
});
export const catalog = shopperQuery({
  args: {},
  returns: v.object({
    pricing: membership,
    request: v.union(
      v.null(),
      v.object({
        status: v.union(v.literal("open"), v.literal("closed")),
        requestedAt: v.number(),
        skuCount: v.number(),
      }),
    ),
    rows: v.array(
      v.object({
        skuId: v.id("skus"),
        sku: v.string(),
        title: v.string(),
        slug: v.union(v.string(), v.null()),
        image: v.union(v.string(), v.null()),
        retailPrice: v.union(v.number(), v.null()),
        saved: v.boolean(),
        price: v.union(
          v.object({ kind: v.literal("negotiated"), unitPrice: v.number() }),
          v.object({ kind: v.literal("requested") }),
          v.object({ kind: v.literal("none") }),
        ),
      }),
    ),
  }),
  handler: async (ctx) => {
    const { found, clientId, client } = await scope(ctx);
    if (!clientId || !found)
      return { pricing: "pending" as const, request: null, rows: [] };
    const saved = await ctx.db
      .query("savedProducts")
      .withIndex("by_client", (q) => q.eq("clientId", clientId))
      .collect();
    const priced = await ctx.db
      .query("clientPrices")
      .withIndex("by_client", (q) => q.eq("clientId", clientId))
      .collect();
    const requests = await ctx.db
      .query("priceRequests")
      .withIndex("by_client", (q) => q.eq("clientId", clientId))
      .collect();
    const request =
      requests.find((r) => r.status.kind === "open") ??
      requests.sort((a, b) => b.requestedAt - a.requestedAt)[0];
    const requested = request?.status.kind === "open" ? request.skuIds : [];
    const ids = new Set([
      ...saved.map((r) => r.skuId),
      ...priced.map((r) => r.skuId),
      ...requested,
    ]);
    const rows = [];
    for (const skuId of ids) {
      const sku = await ctx.db.get(skuId);
      if (!sku) continue;
      const listing = await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) =>
          q.eq("storefrontId", found.storefront._id).eq("skuId", skuId),
        )
        .unique();
      const terms = priced.find((r) => r.skuId === skuId);
      const price =
        client?.membership?.status === "approved" && terms
          ? shopperPrice(termsOf(terms), listing)
          : null;
      rows.push({
        skuId,
        sku: sku.sku,
        title: listing?.title ?? sku.title,
        slug: listing?.active ? listing.slug : null,
        image: listing?.imageUrl ?? null,
        retailPrice: listing?.active ? listing.retailPrice : null,
        saved: saved.some((r) => r.skuId === skuId),
        price: price
          ? { kind: "negotiated" as const, unitPrice: price.unitPrice }
          : requested.includes(skuId)
            ? { kind: "requested" as const }
            : { kind: "none" as const },
      });
    }
    return {
      pricing: client?.membership?.status ?? "pending",
      request: request
        ? {
            status: request.status.kind,
            requestedAt: request.requestedAt,
            skuCount: request.skuIds.length,
          }
        : null,
      rows,
    };
  },
});
export const team = shopperQuery({
  args: {},
  returns: v.array(
    v.object({
      email: v.string(),
      name: v.string(),
      signedIn: v.boolean(),
      isMe: v.boolean(),
      joined: v.object({
        via: v.union(
          v.literal("invite"),
          v.literal("request"),
          v.literal("staff"),
          v.literal("signup"),
          v.literal("order_history"),
        ),
        at: v.union(v.number(), v.null()),
      }),
      canRemove: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const { clientId } = await scope(ctx);
    if (!clientId) return [];
    const users = await clientUsers(ctx, clientId);
    return await Promise.all(
      users.map(async (user) => {
        const link = (await linksFor(ctx, user.email)).find(
          (r) => r.clientId === clientId,
        );
        return {
          email: user.email,
          name: user.name,
          signedIn: user.signedIn,
          isMe: user.email === ctx.shopper.verifiedEmail,
          joined: user.link ?? { via: "order_history" as const, at: null },
          canRemove:
            link?.status.kind === "linked" &&
            link.status.via === "invite" &&
            link.status.by === ctx.shopper.clerkUserId,
        };
      }),
    );
  },
});
export const inviteUser = shopperMutation({
  args: { email: v.string() },
  returns: v.object({ email: v.string(), already: v.boolean() }),
  handler: async (ctx, args) => {
    const { clientId } = await requireMember(ctx);
    const email = mailbox(args.email);
    const already = (await linksFor(ctx, email)).some(
      (r) => r.clientId === clientId && r.status.kind === "linked",
    );
    await linkEmail(
      ctx,
      { userId: ctx.shopper.clerkUserId },
      clientId,
      email,
      "invite",
    );
    return { email, already };
  },
});
export const removeUser = shopperMutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { clientId } = await requireMember(ctx);
    const email = mailbox(args.email);
    const link = (await linksFor(ctx, email)).find(
      (r) => r.clientId === clientId,
    );
    if (
      link?.status.kind !== "linked" ||
      link.status.via !== "invite" ||
      link.status.by !== ctx.shopper.clerkUserId
    )
      refuse("forbidden", "You can only remove people you invited.");
    await unlinkEmail(
      ctx,
      { userId: ctx.shopper.clerkUserId },
      clientId,
      email,
      undefined,
    );
    return null;
  },
});

/** Shopper-facing Net 30 credit standing, balance, open invoices, and recently paid Net 30 invoices. */
export const creditTerms = shopperQuery({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      membershipApproved: v.boolean(),
      terms: v.union(
        v.null(),
        v.object({
          status: v.union(v.literal("active"), v.literal("paused")),
          netDays: v.number(),
          limitCents: v.number(),
          usedCents: v.number(),
          availableCents: v.number(),
          pastDueCount: v.number(),
        }),
      ),
      openInvoices: v.array(
        v.object({
          orderId: v.id("storefrontOrders"),
          orderNumber: v.string(),
          invoiceNumber: v.union(v.string(), v.null()),
          total: v.number(),
          createdAt: v.number(),
          dueDay: v.union(v.string(), v.null()),
          pastDue: v.boolean(),
        }),
      ),
      recentPaidInvoices: v.array(
        v.object({
          orderId: v.id("storefrontOrders"),
          orderNumber: v.string(),
          invoiceNumber: v.union(v.string(), v.null()),
          total: v.number(),
          paidAt: v.union(v.number(), v.null()),
          dueDay: v.union(v.string(), v.null()),
        }),
      ),
    }),
  ),
  handler: async (ctx) => {
    const { clientId, client } = await scope(ctx);
    if (!clientId || !client) return null;
    const today = businessDay(Date.now());
    const activity = await clientTermsActivity(ctx, clientId, today, 5);
    const activeOrPaused =
      client.creditTerms && client.creditTerms.status !== "revoked"
        ? client.creditTerms
        : null;

    const invoiceNumberFor = async (fulfillmentOrderId: Doc<"fulfillmentOrders">["_id"]) => {
      const invoice = await ctx.db
        .query("customerInvoices")
        .withIndex("by_order", (q) => q.eq("orderId", fulfillmentOrderId))
        .unique();
      return invoice?.status === "issued" ? (invoice.invoiceNumber ?? null) : null;
    };

    const [openInvoices, recentPaidInvoices] = await Promise.all([
      Promise.all(
        activity.openOrders.map(async (item) => ({
          orderId: item.storefrontOrderId,
          orderNumber: item.orderNumber,
          invoiceNumber: await invoiceNumberFor(item.fulfillmentOrderId),
          total: item.total,
          createdAt: item.createdAt,
          dueDay: item.dueDay,
          pastDue: item.pastDue,
        })),
      ),
      Promise.all(
        activity.recentPaid.map(async (item) => ({
          orderId: item.storefrontOrderId,
          orderNumber: item.orderNumber,
          invoiceNumber: await invoiceNumberFor(item.fulfillmentOrderId),
          total: item.total,
          paidAt: item.paidAt,
          dueDay: item.dueDay,
        })),
      ),
    ]);

    return {
      membershipApproved: client.membership?.status === "approved",
      terms: activeOrPaused
        ? {
            status: activeOrPaused.status as "active" | "paused",
            netDays: activeOrPaused.netDays,
            limitCents: activeOrPaused.limitCents,
            usedCents: activity.unpaidCents,
            availableCents: Math.max(0, activeOrPaused.limitCents - activity.unpaidCents),
            pastDueCount: activity.pastDueCount,
          }
        : null,
      openInvoices,
      recentPaidInvoices,
    };
  },
});
