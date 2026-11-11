import { v, type Infer } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { customerName, linkEmail, linksFor, unlinkEmail } from "./clients";
import { staffQuery } from "./lib/access";
import { isStaffEmail, membershipsOf } from "./lib/clients";
import { actorV, refuse } from "./lib/command";
import { describeOrderStatus } from "./lib/orderStatus";
import { ths } from "./skus";

export const USERS_PAGE = 50;

const showV = v.union(v.literal("all"), v.literal("signed_in"), v.literal("buyers"), v.literal("never_ordered"));
type Show = Infer<typeof showV>;

type Customer = Doc<"storefrontCustomers">;

const SHOWS: Record<Show, (customer: Customer) => boolean> = {
  all: () => true,
  signed_in: (customer) => customer.clerkUserId !== undefined,
  buyers: (customer) => customer.ordersCount > 0,
  never_ordered: (customer) => customer.ordersCount === 0,
};

function emailOf(customer: Customer): string {
  return customer.email.trim().toLowerCase();
}

function displayName(customer: Customer): string {
  return customerName(customer) || emailOf(customer);
}

async function thsCustomers(ctx: QueryCtx): Promise<Customer[]> {
  const site = await ths(ctx);
  if (!site) return [];
  return await ctx.db
    .query("storefrontCustomers")
    .withIndex("by_storefront_clerk", (q) => q.eq("storefrontId", site.storefront._id))
    .collect();
}

export const directory = staffQuery({
  args: { show: showV, q: v.string(), page: v.number() },
  handler: async (ctx, args) => {
    const [customers, links, clients] = await Promise.all([
      thsCustomers(ctx),
      ctx.db.query("clientUserLinks").collect(),
      ctx.db.query("clients").collect(),
    ]);
    const names = new Map(clients.map((client) => [client._id, client.name]));
    const linksByEmail = new Map<string, Doc<"clientUserLinks">[]>();
    for (const row of links) linksByEmail.set(row.email, [...(linksByEmail.get(row.email) ?? []), row]);

    const counts = { all: customers.length, signedIn: 0, buyers: 0, neverOrdered: 0 };
    for (const customer of customers) {
      if (SHOWS.signed_in(customer)) counts.signedIn += 1;
      if (SHOWS.buyers(customer)) counts.buyers += 1;
      if (SHOWS.never_ordered(customer)) counts.neverOrdered += 1;
    }

    const words = args.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const rows = customers.filter(SHOWS[args.show]).flatMap((customer) => {
      const email = emailOf(customer);
      const memberships = membershipsOf({ email, historyClientId: customer.clientId }, linksByEmail.get(email) ?? []);
      const row = {
        _id: customer._id,
        name: displayName(customer),
        email,
        company: customer.billing?.company?.trim() || null,
        clients: memberships.map(({ clientId }) => ({ _id: clientId, name: names.get(clientId) ?? "Unknown client" })),
        signedIn: customer.clerkUserId !== undefined,
        ordersCount: customer.ordersCount,
        totalSpent: customer.totalSpent,
      };
      const text = [row.name, row.email, row.company ?? "", ...row.clients.map((client) => client.name)].join(" ").toLowerCase();
      return words.every((word) => text.includes(word)) ? [row] : [];
    });
    rows.sort(
      (a, b) =>
        Number(b.ordersCount > 0) - Number(a.ordersCount > 0) ||
        b.totalSpent - a.totalSpent ||
        a.name.localeCompare(b.name) ||
        a.email.localeCompare(b.email),
    );

    const last = Math.max(1, Math.ceil(rows.length / USERS_PAGE));
    const page = Math.min(Math.max(1, Math.floor(args.page) || 1), last);
    return { counts, total: rows.length, page, rows: rows.slice((page - 1) * USERS_PAGE, page * USERS_PAGE) };
  },
});

async function thsCustomer(ctx: QueryCtx | MutationCtx, customerId: Id<"storefrontCustomers">): Promise<Customer | null> {
  const [customer, site] = await Promise.all([ctx.db.get(customerId), ths(ctx)]);
  return customer && site && customer.storefrontId === site.storefront._id ? customer : null;
}

async function ordersOf(ctx: QueryCtx | MutationCtx, customerId: Id<"storefrontCustomers">) {
  return await ctx.db
    .query("storefrontOrders")
    .withIndex("by_customer", (q) => q.eq("customerId", customerId))
    .collect();
}

export const detail = staffQuery({
  args: { customerId: v.id("storefrontCustomers") },
  handler: async (ctx, args) => {
    const customer = await thsCustomer(ctx, args.customerId);
    if (!customer) return null;
    const email = emailOf(customer);
    const staff = isStaffEmail(email);
    const [links, orders, clients] = await Promise.all([
      linksFor(ctx, email),
      ordersOf(ctx, customer._id),
      ctx.db.query("clients").collect(),
    ]);
    orders.sort((a, b) => b.createdAt - a.createdAt);
    const byId = new Map(clients.map((client) => [client._id, client]));
    const named = (clientId: Id<"clients">) => ({ _id: clientId, name: byId.get(clientId)?.name ?? "Unknown client" });
    const approved = (clientId: Id<"clients">) => byId.get(clientId)?.membership?.status === "approved";

    const memberships = membershipsOf({ email, historyClientId: customer.clientId }, links);
    const current = new Set(memberships.map((member) => member.clientId));
    const orderedFor = staff
      ? []
      : [...new Set(orders.flatMap((order) => order.clientId ?? []))].filter((clientId) => !current.has(clientId) && approved(clientId));

    return {
      _id: customer._id,
      name: displayName(customer),
      email,
      phone: customer.billing?.phone?.trim() || null,
      company: customer.billing?.company?.trim() || null,
      signedIn: customer.clerkUserId !== undefined,
      clerkUserId: customer.clerkUserId ?? null,
      wooCommerceId: customer.wooCommerceId ?? null,
      ordersCount: customer.ordersCount,
      totalSpent: customer.totalSpent,
      staff,
      clients: memberships.map((member) => ({ ...member, name: named(member.clientId).name })),
      orderedFor: orderedFor.map(named),
      requests: links.flatMap((row) =>
        row.status.kind === "requested" ? [{ ...named(row.clientId), requestedAt: row.status.at }] : [],
      ),
      linkable: staff
        ? []
        : clients
            .filter((client) => client.membership?.status === "approved" && !current.has(client._id))
            .map((client) => ({ _id: client._id, name: client.name }))
            .sort((a, b) => a.name.localeCompare(b.name)),
      orders: orders.map((order) => ({
        _id: order._id,
        number: order.orderNumber,
        createdAt: order.createdAt,
        status: describeOrderStatus(order.status),
        total: order.total,
        client: order.clientId ? named(order.clientId) : null,
        units: order.lineItems.reduce((sum, line) => sum + line.quantity, 0),
      })),
      canDelete: orders.length === 0 && !staff,
    };
  },
});

async function requireCustomer(ctx: MutationCtx, customerId: Id<"storefrontCustomers">): Promise<Customer> {
  const customer = await thsCustomer(ctx, customerId);
  if (!customer) refuse("not_found", "This person is not a THS customer.");
  return customer;
}

export const linkClient = internalMutation({
  args: { actor: actorV, customerId: v.id("storefrontCustomers"), clientId: v.id("clients") },
  handler: async (ctx, { actor, customerId, clientId }) => {
    const customer = await requireCustomer(ctx, customerId);
    await linkEmail(ctx, actor, clientId, emailOf(customer), "staff");
    return null;
  },
});

export const unlinkClient = internalMutation({
  args: { actor: actorV, customerId: v.id("storefrontCustomers"), clientId: v.id("clients") },
  handler: async (ctx, { actor, customerId, clientId }) => {
    const customer = await requireCustomer(ctx, customerId);
    await unlinkEmail(ctx, actor, clientId, emailOf(customer), customer.clientId);
    return null;
  },
});

/**
 * Deletes a person who never ordered, with every link decision for their
 * email. `clerkUserId` is the sign-in the caller checked against the WMS
 * admin organization; a different one on the record refuses, so the caller
 * never deletes a sign-in it did not check.
 */
export const remove = internalMutation({
  args: { actor: actorV, customerId: v.id("storefrontCustomers"), clerkUserId: v.union(v.string(), v.null()) },
  handler: async (ctx, { customerId, clerkUserId }) => {
    const customer = await requireCustomer(ctx, customerId);
    const email = emailOf(customer);
    if (isStaffEmail(email)) refuse("staff_email", "A staff account cannot be deleted here.");
    const order = await ctx.db
      .query("storefrontOrders")
      .withIndex("by_customer", (q) => q.eq("customerId", customerId))
      .first();
    if (order) refuse("has_orders", `${displayName(customer)} has orders, so they stay on record.`);
    if ((customer.clerkUserId ?? null) !== clerkUserId) {
      refuse("changed", "This person's shop sign-in changed. Reload the page and try again.");
    }
    for (const row of await linksFor(ctx, email)) await ctx.db.delete(row._id);
    await ctx.db.delete(customer._id);
    return { clerkUserId };
  },
});
