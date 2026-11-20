import type { WithoutSystemFields } from "convex/server";
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx, type QueryCtx } from "./_generated/server";
import { staffQuery } from "./lib/access";
import {
  chooseClient,
  clientOfCustomer,
  clientSummary,
  companyKey,
  historyPrices,
  isStaffEmail,
  latestPaidLines,
  membershipsOf,
  planPrices,
  profitOf,
  termsOf,
  type ClientChoice,
  type ClientUserLinkStatus,
  type CompanyKey,
  type LinkVia,
} from "./lib/clients";
import { actorV, refuse, requireMoney, type Actor } from "./lib/command";
import { countsAsSale, describeOrderStatus } from "./lib/orderStatus";
import { sameValue } from "./lib/sameValue";
import { ths } from "./skus";

export const upsert = internalMutation({
  args: {
    actor: actorV,
    slug: v.string(),
    name: v.string(),
    status: v.optional(v.union(v.literal("active"), v.literal("paused"))),
    contactEmail: v.optional(v.string()),
    listsOtc: v.boolean(),
    listsProviderOnly: v.boolean(),
    packingSlipName: v.optional(v.string()),
    hideSupplierIdentity: v.boolean(),
  },
  handler: async (ctx, args) => {
    const slug = args.slug.trim().toLowerCase();
    const existing = await ctx.db
      .query("clients")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique();

    const fields = {
      slug,
      name: args.name.trim(),
      status: args.status ?? "active",
      contactEmail: args.contactEmail,
      listsOtc: args.listsOtc,
      listsProviderOnly: args.listsProviderOnly,
      packingSlipName: args.packingSlipName,
      hideSupplierIdentity: args.hideSupplierIdentity,
    };

    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }

    return await ctx.db.insert("clients", fields);
  },
});

export const setWholesalePrice = internalMutation({
  args: {
    actor: actorV,
    clientSlug: v.string(),
    sku: v.string(),
    unitPrice: v.number(),
  },
  handler: async (ctx, args) => {
    if (!(args.unitPrice >= 0)) {
      throw new Error("Wholesale price must be zero or greater.");
    }

    const client = await ctx.db
      .query("clients")
      .withIndex("by_slug", (q) => q.eq("slug", args.clientSlug.trim().toLowerCase()))
      .unique();
    if (!client) throw new Error(`Unknown client ${args.clientSlug}`);

    const sku = await ctx.db
      .query("skus")
      .withIndex("by_sku", (q) => q.eq("sku", args.sku.trim()))
      .unique();
    if (!sku) throw new Error(`Unknown SKU ${args.sku}`);

    const existing = await ctx.db
      .query("wholesalePrices")
      .withIndex("by_client_sku", (q) =>
        q.eq("clientId", client._id).eq("skuId", sku._id),
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { unitPrice: args.unitPrice });
      return existing._id;
    }

    return await ctx.db.insert("wholesalePrices", {
      clientId: client._id,
      skuId: sku._id,
      unitPrice: args.unitPrice,
    });
  },
});

export const pricesForClient = staffQuery({
  args: { clientSlug: v.string() },
  handler: async (ctx, args) => {
    const client = await ctx.db
      .query("clients")
      .withIndex("by_slug", (q) => q.eq("slug", args.clientSlug.trim().toLowerCase()))
      .unique();
    if (!client) return [];

    const prices = await ctx.db
      .query("wholesalePrices")
      .withIndex("by_client", (q) => q.eq("clientId", client._id))
      .collect();

    const rows = await Promise.all(
      prices.map(async (price) => {
        const sku = await ctx.db.get(price.skuId);
        return {
          ...price,
          sku: sku?.sku ?? "unknown",
          title: sku?.title ?? "Unknown SKU",
          distributionClass: sku?.distributionClass ?? "unclassified",
        };
      }),
    );

    return rows.sort((a, b) => a.sku.localeCompare(b.sku));
  },
});

export async function namesForKey(ctx: QueryCtx, key: CompanyKey | null) {
  if (key === null) return [];
  return await ctx.db
    .query("clientCompanyNames")
    .withIndex("by_key", (q) => q.eq("key", key))
    .collect();
}

export async function freeSlug(ctx: QueryCtx, key: CompanyKey): Promise<string> {
  let slug: string = key;
  for (let n = 2; await ctx.db.query("clients").withIndex("by_slug", (q) => q.eq("slug", slug)).first(); n += 1) {
    slug = `${key}-${n}`;
  }
  return slug;
}

async function createClient(ctx: MutationCtx, key: CompanyKey, name: string): Promise<Id<"clients">> {
  const clientId = await ctx.db.insert("clients", {
    slug: await freeSlug(ctx, key),
    name,
    status: "active",
    listsOtc: true,
    listsProviderOnly: false,
    hideSupplierIdentity: false,
    membership: { status: "approved", approvedAt: Date.now(), basis: "order_history" },
  });
  await ctx.db.insert("clientCompanyNames", { key, name, clientId });
  return clientId;
}

/**
 * Points an order at the client its billing company names, creating that
 * client when the order is a sale. With `apply` false it only reports the
 * choice. Returns the choice and every client whose orders this touched.
 */
export async function assignOrderClient(
  ctx: MutationCtx,
  order: Doc<"storefrontOrders">,
  apply = true,
): Promise<{ choice: ClientChoice<Id<"clients">>; touched: Id<"clients">[] }> {
  const names = await namesForKey(ctx, companyKey(order.billing.company));
  const choice = chooseClient({ status: order.status, company: order.billing.company }, () => names[0]?.clientId);
  if (!apply) return { choice, touched: [] };
  let clientId: Id<"clients"> | undefined;
  if (choice.kind === "create") {
    clientId = await createClient(ctx, choice.key, choice.name);
  } else if (choice.kind === "join") {
    clientId = choice.clientId;
    if (!names.some((row) => row.name === choice.name)) {
      await ctx.db.insert("clientCompanyNames", { key: choice.key, name: choice.name, clientId });
    }
  }
  if (order.clientId !== clientId) await ctx.db.patch(order._id, { clientId });
  const touched = [order.clientId, clientId].filter((id): id is Id<"clients"> => id !== undefined);
  return { choice, touched: [...new Set(touched)] };
}

async function retailPrice(ctx: QueryCtx, storefrontId: Id<"storefronts"> | undefined, skuId: Id<"skus">) {
  const listing = storefrontId
    ? await ctx.db
        .query("storefrontListings")
        .withIndex("by_storefront_sku", (q) => q.eq("storefrontId", storefrontId).eq("skuId", skuId))
        .unique()
    : null;
  if (listing) return listing.retailPrice;
  return (await ctx.db.get(skuId))?.wooRetailPrice;
}

async function retailPrices(ctx: QueryCtx, storefrontId: Id<"storefronts"> | undefined, skuIds: Iterable<Id<"skus">>) {
  const retail = new Map<Id<"skus">, number>();
  for (const skuId of skuIds) {
    const price = await retailPrice(ctx, storefrontId, skuId);
    if (price !== undefined) retail.set(skuId, price);
  }
  return retail;
}

async function clientOrders(ctx: QueryCtx, clientId: Id<"clients">) {
  return await ctx.db
    .query("storefrontOrders")
    .withIndex("by_client_created", (q) => q.eq("clientId", clientId))
    .order("desc")
    .collect();
}

async function saleLines(ctx: QueryCtx, orders: Doc<"storefrontOrders">[]) {
  const rows = await Promise.all(
    orders
      .filter((order) => countsAsSale(order.status))
      .map((order) =>
        ctx.db
          .query("storefrontOrderLines")
          .withIndex("by_order", (q) => q.eq("orderId", order._id))
          .collect(),
      ),
  );
  return rows.flat();
}

export type RefreshTally = { client: number; users: number; prices: number };

/**
 * Recomputes a client's company details, order stats, users, and
 * order-history prices from its current orders, and writes only what
 * differs, so a repeat writes nothing. With `apply` false it only counts.
 */
export async function refreshClient(ctx: MutationCtx, clientId: Id<"clients">, apply = true): Promise<RefreshTally> {
  const client = await ctx.db.get(clientId);
  if (!client) return { client: 0, users: 0, prices: 0 };
  const orders = await clientOrders(ctx, clientId);

  const summary = clientSummary(
    orders.map((order) => ({
      status: order.status,
      total: order.total,
      refundTotal: order.woo?.refundTotal ?? 0,
      createdAt: order.createdAt,
      billing: order.billing,
    })),
  );
  const clientChanged = !sameValue(client.company, summary.company) || !sameValue(client.orderStats, summary.orderStats);

  const users = await ctx.db
    .query("storefrontCustomers")
    .withIndex("by_client", (q) => q.eq("clientId", clientId))
    .collect();
  const candidates = new Set([...orders.map((order) => order.customerId), ...users.map((user) => user._id)]);
  const userMoves: Array<{ id: Id<"storefrontCustomers">; clientId: Id<"clients"> | undefined }> = [];
  for (const customerId of candidates) {
    const customer = await ctx.db.get(customerId);
    if (!customer) continue;
    const wanted = isStaffEmail(customer.email)
      ? undefined
      : clientOfCustomer(
          customer.email,
          await ctx.db
            .query("storefrontOrders")
            .withIndex("by_customer", (q) => q.eq("customerId", customerId))
            .collect(),
        );
    if (customer.clientId !== wanted) userMoves.push({ id: customerId, clientId: wanted });
  }

  const lines = await saleLines(ctx, orders);
  const retail = await retailPrices(ctx, (await ths(ctx))?.storefront._id, latestPaidLines(lines).keys());
  const stored = await ctx.db
    .query("clientPrices")
    .withIndex("by_client", (q) => q.eq("clientId", clientId))
    .collect();
  const plan = planPrices(stored, historyPrices(lines, retail));

  if (apply) {
    if (clientChanged) await ctx.db.patch(clientId, { company: summary.company, orderStats: summary.orderStats });
    for (const move of userMoves) await ctx.db.patch(move.id, { clientId: move.clientId });
    for (const price of plan.insert) await ctx.db.insert("clientPrices", { clientId, ...price });
    for (const { _id, ...price } of plan.replace) await ctx.db.patch(_id, price);
    for (const id of plan.remove) await ctx.db.delete(id);
  }
  return {
    client: clientChanged ? 1 : 0,
    users: userMoves.length,
    prices: plan.insert.length + plan.replace.length + plan.remove.length,
  };
}

/**
 * Assigns each order's client, sales first so a sale's new client is there
 * for the rest. Each touched client refreshes in its own transaction, so a
 * failed refresh never fails the order sync that triggered it.
 */
export async function syncOrderClients(ctx: MutationCtx, orderIds: Id<"storefrontOrders">[]) {
  const orders = (await Promise.all(orderIds.map((id) => ctx.db.get(id)))).filter((order) => order !== null);
  orders.sort((a, b) => Number(countsAsSale(b.status)) - Number(countsAsSale(a.status)));
  const touched = new Set<Id<"clients">>();
  for (const order of orders) {
    for (const clientId of (await assignOrderClient(ctx, order)).touched) touched.add(clientId);
  }
  for (const clientId of touched) await ctx.scheduler.runAfter(0, internal.clients.refresh, { clientId });
}

export const refresh = internalMutation({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => await refreshClient(ctx, args.clientId),
});

/**
 * Sets what one client pays for one SKU. `staff` and `retail` are staff
 * decisions that order history never touches; `order_history` drops the
 * decision and re-derives the inferred price in the same transaction.
 */
export const setPrice = internalMutation({
  args: {
    actor: actorV,
    clientId: v.id("clients"),
    skuId: v.id("skus"),
    price: v.union(
      v.object({ kind: v.literal("staff"), unitPrice: v.number() }),
      v.object({ kind: v.literal("retail") }),
      v.object({ kind: v.literal("order_history") }),
    ),
  },
  handler: async (ctx, { clientId, skuId, price }) => {
    const client = await ctx.db.get(clientId);
    if (!client) refuse("not_found", "Client not found.");
    if (!client.membership) refuse("no_membership", `${client.name} has no membership.`);
    if (!(await ctx.db.get(skuId))) refuse("not_found", "Product not found.");
    const held = await ctx.db
      .query("clientPrices")
      .withIndex("by_client_sku", (q) => q.eq("clientId", clientId).eq("skuId", skuId))
      .unique();
    const terms = held ? termsOf(held) : null;

    if (price.kind === "order_history") {
      if (held && terms?.kind !== "order_history") await ctx.db.delete(held._id);
      await refreshClient(ctx, clientId);
      return null;
    }

    const setAt = Date.now();
    let row: WithoutSystemFields<Doc<"clientPrices">>;
    if (price.kind === "retail") {
      if (terms?.kind === "retail") return null;
      row = { clientId, skuId, basis: { kind: "retail", setAt } };
    } else {
      const unitPrice = requireMoney(price.unitPrice, "A price");
      if (terms?.kind === "staff" && terms.unitPrice === unitPrice) return null;
      row = { clientId, skuId, unitPrice, basis: { kind: "staff", setAt } };
    }
    if (held) await ctx.db.replace(held._id, row);
    else await ctx.db.insert("clientPrices", row);
    return null;
  },
});

const MAILBOX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function mailbox(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!MAILBOX.test(normalized)) refuse("invalid_email", "Enter an email address like name@company.com.");
  return normalized;
}

export async function linksFor(ctx: QueryCtx | MutationCtx, email: string) {
  return await ctx.db
    .query("clientUserLinks")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
}

async function decide(ctx: MutationCtx, rows: Doc<"clientUserLinks">[], email: string, clientId: Id<"clients">, status: ClientUserLinkStatus) {
  const here = rows.find((row) => row.clientId === clientId);
  if (here) await ctx.db.patch(here._id, { status });
  else await ctx.db.insert("clientUserLinks", { email, clientId, status });
}

export async function linkEmail(ctx: MutationCtx, actor: Pick<Actor, "userId">, clientId: Id<"clients">, email: string, via: "invite" | "staff") {
  if (isStaffEmail(email)) refuse("staff_email", "A staff email cannot be linked to a client.");
  const client = await ctx.db.get(clientId);
  if (!client) refuse("not_found", "Client not found.");
  if (client.membership?.status !== "approved") refuse("no_membership", `${client.name} has no approved membership.`);
  const rows = await linksFor(ctx, email);
  if (rows.some((row) => row.clientId === clientId && row.status.kind === "linked")) return;
  await decide(ctx, rows, email, clientId, { kind: "linked", at: Date.now(), by: actor.userId, via });
}

/** Writes `removed` rather than deleting the row, so order history never adds the person back. */
export async function unlinkEmail(
  ctx: MutationCtx,
  actor: Pick<Actor, "userId">,
  clientId: Id<"clients">,
  email: string,
  historyClientId: Id<"clients"> | undefined,
) {
  const rows = await linksFor(ctx, email);
  if (!membershipsOf({ email, historyClientId }, rows).some((member) => member.clientId === clientId)) {
    refuse("not_found", "This person is not a user of the client.");
  }
  await decide(ctx, rows, email, clientId, { kind: "removed", at: Date.now(), by: actor.userId });
}

export const inviteUser = internalMutation({
  args: { actor: actorV, clientId: v.id("clients"), email: v.string() },
  handler: async (ctx, { actor, clientId, email: raw }) => {
    const email = mailbox(raw);
    await linkEmail(ctx, actor, clientId, email, "invite");
    return { email };
  },
});

export const approveUser = internalMutation({
  args: { actor: actorV, clientId: v.id("clients"), email: v.string() },
  handler: async (ctx, { actor, clientId, email: raw }) => {
    const email = raw.trim().toLowerCase();
    const here = (await linksFor(ctx, email)).find((row) => row.clientId === clientId);
    if (here?.status.kind !== "requested") refuse("not_found", "No request from this email.");
    const client = await ctx.db.get(clientId);
    if (!client) refuse("not_found", "Client not found.");
    if (client.membership?.status !== "approved") refuse("no_membership", `${client.name} has no approved membership.`);
    await ctx.db.patch(here._id, { status: { kind: "linked", at: Date.now(), by: actor.userId, via: "request" } });
    return null;
  },
});

export const declineUser = internalMutation({
  args: { actor: actorV, clientId: v.id("clients"), email: v.string() },
  handler: async (ctx, { actor, clientId, email: raw }) => {
    const email = raw.trim().toLowerCase();
    const here = (await linksFor(ctx, email)).find((row) => row.clientId === clientId);
    if (here?.status.kind !== "requested") refuse("not_found", "No request from this email.");
    await ctx.db.patch(here._id, { status: { kind: "declined", at: Date.now(), by: actor.userId } });
    return null;
  },
});

export const removeUser = internalMutation({
  args: { actor: actorV, clientId: v.id("clients"), email: v.string() },
  handler: async (ctx, { actor, clientId, email: raw }) => {
    const email = raw.trim().toLowerCase();
    const customer = await thsCustomerByEmail(ctx, email);
    await unlinkEmail(ctx, actor, clientId, email, customer?.clientId);
    return null;
  },
});

const DECIDED = { approve: "approved", decline: "declined" } as const;

/** Staff answer a pending membership. Deciding the same way twice changes nothing. */
export const decideMembership = internalMutation({
  args: { actor: actorV, clientId: v.id("clients"), decision: v.union(v.literal("approve"), v.literal("decline")) },
  handler: async (ctx, { clientId, decision }) => {
    const client = await ctx.db.get(clientId);
    if (!client) refuse("not_found", "Client not found.");
    if (!client.membership) refuse("no_membership", `${client.name} has no membership.`);
    if (client.membership.status === DECIDED[decision]) return null;
    const at = Date.now();
    await ctx.db.patch(clientId, {
      membership: decision === "approve" ? { status: "approved", approvedAt: at, basis: "staff" } : { status: "declined", declinedAt: at },
    });
    return null;
  },
});

export const closePriceRequest = internalMutation({
  args: { actor: actorV, requestId: v.id("priceRequests") },
  handler: async (ctx, { actor, requestId }) => {
    const request = await ctx.db.get(requestId);
    if (!request) refuse("not_found", "Price request not found.");
    if (request.status.kind === "closed") return null;
    await ctx.db.patch(requestId, { status: { kind: "closed", at: Date.now(), by: actor.userId } });
    return null;
  },
});

export type ClientUser = {
  _id: string;
  customerId: Id<"storefrontCustomers"> | null;
  name: string;
  email: string;
  ordersCount: number;
  totalSpent: number;
  signedIn: boolean;
  link: { via: LinkVia; at: number } | null;
};

export type ClientRequest = { email: string; name: string | null; requestedAt: number };

export function customerName(customer: { firstName?: string; lastName?: string }): string {
  return `${customer.firstName ?? ""} ${customer.lastName ?? ""}`.trim();
}

/** The signed-in THS customer when there is one, so a link shows that account rather than an older import. */
export async function thsCustomerByEmail(ctx: QueryCtx | MutationCtx, email: string): Promise<Doc<"storefrontCustomers"> | null> {
  const site = await ths(ctx);
  if (!site) return null;
  const rows = await ctx.db
    .query("storefrontCustomers")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const onStore = rows.filter((row) => row.storefrontId === site.storefront._id);
  return onStore.find((row) => row.clerkUserId !== undefined) ?? onStore[0] ?? null;
}

function userFromCustomer(customer: Doc<"storefrontCustomers">, link: ClientUser["link"]): ClientUser {
  const email = customer.email.trim().toLowerCase();
  return {
    _id: customer._id,
    customerId: customer._id,
    name: customerName(customer) || email,
    email,
    ordersCount: customer.ordersCount,
    totalSpent: customer.totalSpent,
    signedIn: customer.clerkUserId !== undefined,
    link,
  };
}

/** Everyone `membershipsOf` counts as a user of this client: its order-history customers and its staff links. */
export async function clientUsers(ctx: QueryCtx | MutationCtx, clientId: Id<"clients">): Promise<ClientUser[]> {
  const history = await ctx.db
    .query("storefrontCustomers")
    .withIndex("by_client", (q) => q.eq("clientId", clientId))
    .collect();
  const links = await ctx.db
    .query("clientUserLinks")
    .withIndex("by_client", (q) => q.eq("clientId", clientId))
    .collect();
  const byEmail = new Map<string, ClientUser>();

  const membership = (email: string, historyClientId: Id<"clients"> | undefined) =>
    membershipsOf(
      { email, historyClientId },
      links.filter((link) => link.email === email),
    ).find((member) => member.clientId === clientId);

  for (const customer of history) {
    const email = customer.email.trim().toLowerCase();
    if (email === "") continue;
    const member = membership(email, customer.clientId);
    if (member) byEmail.set(email, userFromCustomer(customer, member.at === null ? null : { via: member.via, at: member.at }));
  }

  for (const link of links) {
    if (byEmail.has(link.email) || link.status.kind !== "linked") continue;
    const info = { via: link.status.via, at: link.status.at };
    const customer = await thsCustomerByEmail(ctx, link.email);
    byEmail.set(
      link.email,
      customer
        ? userFromCustomer(customer, info)
        : { _id: link._id, customerId: null, name: link.email, email: link.email, ordersCount: 0, totalSpent: 0, signedIn: false, link: info },
    );
  }

  return [...byEmail.values()].sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
}

export async function clientRequests(ctx: QueryCtx | MutationCtx, clientId: Id<"clients">): Promise<ClientRequest[]> {
  const links = await ctx.db
    .query("clientUserLinks")
    .withIndex("by_client", (q) => q.eq("clientId", clientId))
    .collect();
  const requests: ClientRequest[] = [];
  for (const link of links) {
    if (link.status.kind !== "requested") continue;
    const customer = await thsCustomerByEmail(ctx, link.email);
    const name = customer ? customerName(customer) : "";
    requests.push({ email: link.email, name: name || null, requestedAt: link.status.at });
  }
  return requests.sort((a, b) => a.requestedAt - b.requestedAt || a.email.localeCompare(b.email));
}

function personName(address: { firstName: string; lastName: string }): string {
  return `${address.firstName} ${address.lastName}`.trim();
}

function place(client: Doc<"clients">): string | null {
  const address = client.company?.address;
  if (!address) return null;
  return [address.city, address.state].filter((part) => part.trim() !== "").join(", ") || null;
}

export async function openPriceRequest(ctx: QueryCtx, clientId: Id<"clients">) {
  return await ctx.db
    .query("priceRequests")
    .withIndex("by_client", (q) => q.eq("clientId", clientId))
    .filter((q) => q.eq(q.field("status.kind"), "open"))
    .first();
}

/** Another client holding this client's company key, which may be the same business. Only a client that joined on the shop can be one. */
async function possibleDuplicateOf(ctx: QueryCtx, client: Doc<"clients">) {
  if (!client.signup) return null;
  const other = (await namesForKey(ctx, companyKey(client.name))).find((row) => row.clientId !== client._id);
  const held = other ? await ctx.db.get(other.clientId) : null;
  return held ? { _id: held._id, name: held.name } : null;
}

type Contact = { name: string | null; email: string; phone: string | null };

async function contactFor(ctx: QueryCtx, email: string, fallbackPhone: string | null): Promise<Contact> {
  const customer = await thsCustomerByEmail(ctx, email);
  return {
    name: (customer && customerName(customer)) || null,
    email,
    phone: customer?.billing?.phone?.trim() || fallbackPhone,
  };
}

/** Every decision waiting on staff, oldest first, with who to call about it. */
export const reviewQueue = staffQuery({
  args: {},
  handler: async (ctx) => {
    const [pending, open] = await Promise.all([
      ctx.db
        .query("clients")
        .withIndex("by_membership", (q) => q.eq("membership.status", "pending"))
        .collect(),
      ctx.db
        .query("priceRequests")
        .withIndex("by_status", (q) => q.eq("status.kind", "open"))
        .collect(),
    ]);
    const memberships = await Promise.all(
      pending.map(async (client) => ({
        kind: "membership" as const,
        clientId: client._id,
        clientName: client.name,
        at: client.membership?.status === "pending" ? client.membership.requestedAt : client._creationTime,
        place: place(client),
        license: client.signup ? { number: client.signup.licenseNumber, state: client.signup.licenseState } : null,
        possibleDuplicateOf: await possibleDuplicateOf(ctx, client),
        contact: client.signup
          ? await contactFor(ctx, client.signup.email, client.signup.phone)
          : client.contactEmail
            ? await contactFor(ctx, client.contactEmail, null)
            : null,
      })),
    );
    const pricing = await Promise.all(
      open.map(async (request) => {
        const client = await ctx.db.get(request.clientId);
        const prices = await ctx.db
          .query("clientPrices")
          .withIndex("by_client", (q) => q.eq("clientId", request.clientId))
          .collect();
        const priced = new Set(prices.filter((row) => termsOf(row).kind !== "retail").map((row) => row.skuId));
        return {
          kind: "pricing" as const,
          requestId: request._id,
          clientId: request.clientId,
          clientName: client?.name ?? "Unknown client",
          at: request.requestedAt,
          place: client ? place(client) : null,
          products: request.skuIds.length,
          priced: request.skuIds.filter((skuId) => priced.has(skuId)).length,
          contact: await contactFor(ctx, request.requestedBy, client?.signup?.phone ?? null),
        };
      }),
    );
    return [...memberships, ...pricing].sort((a, b) => a.at - b.at);
  },
});

export const directory = staffQuery({
  args: {},
  handler: async (ctx) => {
    const clients = await ctx.db.query("clients").collect();
    const rows = await Promise.all(
      clients.map(async (client) => {
        const [names, storefront, users, requests, prices, openRequest] = await Promise.all([
          ctx.db
            .query("clientCompanyNames")
            .withIndex("by_client", (q) => q.eq("clientId", client._id))
            .collect(),
          ctx.db
            .query("storefronts")
            .withIndex("by_client", (q) => q.eq("clientId", client._id))
            .first(),
          clientUsers(ctx, client._id),
          clientRequests(ctx, client._id),
          ctx.db
            .query("clientPrices")
            .withIndex("by_client", (q) => q.eq("clientId", client._id))
            .collect(),
          openPriceRequest(ctx, client._id),
        ]);
        return {
          _id: client._id,
          name: client.name,
          slug: client.slug,
          place: place(client),
          companyNames: names.map((row) => row.name),
          membership: client.membership ?? null,
          storefront: storefront ? { name: storefront.name, slug: storefront.slug } : null,
          users: users.length,
          requests: requests.length,
          orderCount: client.orderStats?.orderCount ?? 0,
          totalSpent: client.orderStats?.totalSpent ?? 0,
          lastOrderAt: client.orderStats?.lastOrderAt ?? null,
          negotiatedPrices: prices.filter((row) => termsOf(row).kind !== "retail").length,
          openPriceRequest: openRequest !== null,
        };
      }),
    );
    return rows.sort((a, b) => (b.lastOrderAt ?? 0) - (a.lastOrderAt ?? 0) || a.name.localeCompare(b.name));
  },
});

export const detail = staffQuery({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => {
    const client = await ctx.db.get(args.clientId);
    if (!client) return null;
    const [names, storefront, users, requests, stored, orders, site, savedRows, priceRequestRows, duplicate, salesperson] = await Promise.all([
      ctx.db
        .query("clientCompanyNames")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect(),
      ctx.db
        .query("storefronts")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .first(),
      clientUsers(ctx, client._id),
      clientRequests(ctx, client._id),
      ctx.db
        .query("clientPrices")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect(),
      clientOrders(ctx, client._id),
      ths(ctx),
      ctx.db
        .query("savedProducts")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect(),
      ctx.db
        .query("priceRequests")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect(),
      possibleDuplicateOf(ctx, client),
      client.signup?.salespersonId ? ctx.db.get(client.signup.salespersonId) : null,
    ]);
    const lines = await saleLines(ctx, orders);
    const skus = new Map<Id<"skus">, Doc<"skus"> | null>();
    for (const skuId of new Set([
      ...stored.map((price) => price.skuId),
      ...lines.flatMap((line) => line.skuId ?? []),
      ...savedRows.map((row) => row.skuId),
      ...priceRequestRows.flatMap((row) => row.skuIds),
    ])) {
      skus.set(skuId, await ctx.db.get(skuId));
    }
    const termsBySku = new Map(stored.map((row) => [row.skuId, termsOf(row)]));
    const product = (skuId: Id<"skus">) => {
      const sku = skus.get(skuId);
      const terms = termsBySku.get(skuId);
      return {
        skuId,
        sku: sku?.sku ?? "unknown",
        title: sku?.title ?? "Unknown SKU",
        negotiatedPrice: terms && terms.kind !== "retail" ? terms.unitPrice : null,
      };
    };
    const closedAt = (row: Doc<"priceRequests">) => (row.status.kind === "closed" ? row.status.at : Infinity);
    const priceRequests = [
      ...priceRequestRows.filter((row) => row.status.kind === "open"),
      ...priceRequestRows
        .filter((row) => row.status.kind === "closed")
        .sort((a, b) => closedAt(b) - closedAt(a))
        .slice(0, 5),
    ].map((row) => ({
      _id: row._id,
      requestedAt: row.requestedAt,
      requestedBy: row.requestedBy,
      status: row.status,
      products: row.skuIds.map(product),
    }));

    const numbers = new Map(orders.map((order) => [order._id, order.orderNumber]));
    const retail = await retailPrices(ctx, site?.storefront._id, skus.keys());
    const inferred = historyPrices(lines, retail);
    const prices = stored.map((row) => {
      const sku = skus.get(row.skuId);
      const retailPrice = retail.get(row.skuId) ?? null;
      const terms = termsOf(row);
      const unitPrice = terms.kind === "retail" ? null : terms.unitPrice;
      const history = inferred.get(row.skuId);
      return {
        _id: row._id,
        skuId: row.skuId,
        sku: sku?.sku ?? "unknown",
        title: sku?.title ?? "Unknown SKU",
        terms,
        unitPrice,
        retailPrice,
        percentBelowRetail: retailPrice && unitPrice !== null ? Math.round(((retailPrice - unitPrice) / retailPrice) * 1000) / 10 : null,
        cost: sku?.cost ?? null,
        ...profitOf(unitPrice ?? retailPrice, sku?.cost ?? null),
        inferred: history
          ? { unitPrice: history.unitPrice, orderId: history.orderId, orderNumber: numbers.get(history.orderId) ?? null, orderedAt: history.orderedAt }
          : null,
        orderNumber: terms.kind === "order_history" ? (numbers.get(terms.orderId) ?? null) : null,
      };
    });
    prices.sort((a, b) => a.title.localeCompare(b.title));

    const products = new Map<
      string,
      { skuId: Id<"skus"> | null; sku: string; title: string; orders: Set<Id<"storefrontOrders">>; units: number; lastPrice: number; lastOrderedAt: number }
    >();
    for (const line of lines) {
      const id = line.skuId ?? `sku:${line.sku}`;
      const sku = line.skuId ? skus.get(line.skuId) : null;
      const held = products.get(id) ?? {
        skuId: line.skuId ?? null,
        sku: sku?.sku ?? line.sku,
        title: sku?.title ?? line.title,
        orders: new Set(),
        units: 0,
        lastPrice: line.unitPrice,
        lastOrderedAt: line.orderedAt,
      };
      held.orders.add(line.orderId);
      held.units += line.quantity;
      if (line.orderedAt > held.lastOrderedAt) {
        held.lastOrderedAt = line.orderedAt;
        held.lastPrice = line.unitPrice;
      }
      products.set(id, held);
    }

    const contacts = new Map<string, { name: string; email: string | null; phone: string | null; lastSeenAt: number }>();
    const shipTo = new Map<string, { address: Doc<"storefrontOrders">["shipping"]; orders: number; lastUsedAt: number }>();
    for (const order of orders) {
      const email = order.billing.email?.trim().toLowerCase() || null;
      const contact = {
        name: personName(order.billing),
        email: isStaffEmail(email ?? "") ? null : email,
        phone: order.billing.phone?.trim() || null,
      };
      const who = [contact.name.toLowerCase(), contact.email, contact.phone].join("|");
      if (!contacts.has(who) && (contact.name || contact.email || contact.phone)) contacts.set(who, { ...contact, lastSeenAt: order.createdAt });
      const ship = order.shipping;
      if (ship.address1.trim() === "") continue;
      const where = [ship.address1, ship.address2 ?? "", ship.city, ship.state, ship.postcode].join("|").toLowerCase().replace(/\s+/g, " ");
      const held = shipTo.get(where);
      if (held) held.orders += 1;
      else shipTo.set(where, { address: ship, orders: 1, lastUsedAt: order.createdAt });
    }

    return {
      _id: client._id,
      name: client.name,
      slug: client.slug,
      status: client.status,
      membership: client.membership ?? null,
      signup: client.signup ? { ...client.signup, salesperson: salesperson ? { _id: salesperson._id, name: salesperson.name } : null } : null,
      possibleDuplicateOf: duplicate,
      company: client.company ?? null,
      orderStats: client.orderStats ?? null,
      companyNames: names.map((row) => row.name).sort((a, b) => a.localeCompare(b)),
      storefront: storefront ? { name: storefront.name, slug: storefront.slug } : null,
      users,
      requests,
      contacts: [...contacts.values()],
      shipTo: [...shipTo.values()],
      prices,
      saved: savedRows
        .sort((a, b) => b.savedAt - a.savedAt)
        .map((row) => ({ ...product(row.skuId), savedAt: row.savedAt, savedBy: row.savedBy })),
      priceRequests,
      products: [...products.values()]
        .map(({ orders: ids, ...product }) => ({ ...product, orders: ids.size }))
        .sort((a, b) => b.lastOrderedAt - a.lastOrderedAt),
      orders: orders.map((order) => ({
        _id: order._id,
        number: order.orderNumber,
        createdAt: order.createdAt,
        placedBy: personName(order.billing) || order.email,
        email: order.email,
        units: order.lineItems.reduce((sum, line) => sum + line.quantity, 0),
        total: order.total,
        status: describeOrderStatus(order.status),
      })),
    };
  },
});
