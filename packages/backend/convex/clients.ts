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
  planPrices,
  profitOf,
  termsOf,
  type ClientChoice,
  type CompanyKey,
} from "./lib/clients";
import { actorV, refuse, requireMoney } from "./lib/command";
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

async function namesForKey(ctx: QueryCtx, key: CompanyKey | null) {
  if (key === null) return [];
  return await ctx.db
    .query("clientCompanyNames")
    .withIndex("by_key", (q) => q.eq("key", key))
    .collect();
}

async function createClient(ctx: MutationCtx, key: CompanyKey, name: string): Promise<Id<"clients">> {
  let slug: string = key;
  for (let n = 2; await ctx.db.query("clients").withIndex("by_slug", (q) => q.eq("slug", slug)).first(); n += 1) {
    slug = `${key}-${n}`;
  }
  const clientId = await ctx.db.insert("clients", {
    slug,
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

function personName(address: { firstName: string; lastName: string }): string {
  return `${address.firstName} ${address.lastName}`.trim();
}

function place(client: Doc<"clients">): string | null {
  const address = client.company?.address;
  if (!address) return null;
  return [address.city, address.state].filter((part) => part.trim() !== "").join(", ") || null;
}

export const directory = staffQuery({
  args: {},
  handler: async (ctx) => {
    const clients = await ctx.db.query("clients").collect();
    const rows = await Promise.all(
      clients.map(async (client) => {
        const [names, storefront, users, prices] = await Promise.all([
          ctx.db
            .query("clientCompanyNames")
            .withIndex("by_client", (q) => q.eq("clientId", client._id))
            .collect(),
          ctx.db
            .query("storefronts")
            .withIndex("by_client", (q) => q.eq("clientId", client._id))
            .first(),
          ctx.db
            .query("storefrontCustomers")
            .withIndex("by_client", (q) => q.eq("clientId", client._id))
            .collect(),
          ctx.db
            .query("clientPrices")
            .withIndex("by_client", (q) => q.eq("clientId", client._id))
            .collect(),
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
          orderCount: client.orderStats?.orderCount ?? 0,
          totalSpent: client.orderStats?.totalSpent ?? 0,
          lastOrderAt: client.orderStats?.lastOrderAt ?? null,
          negotiatedPrices: prices.filter((row) => termsOf(row).kind !== "retail").length,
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
    const [names, storefront, users, stored, orders, site] = await Promise.all([
      ctx.db
        .query("clientCompanyNames")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect(),
      ctx.db
        .query("storefronts")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .first(),
      ctx.db
        .query("storefrontCustomers")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect(),
      ctx.db
        .query("clientPrices")
        .withIndex("by_client", (q) => q.eq("clientId", client._id))
        .collect(),
      clientOrders(ctx, client._id),
      ths(ctx),
    ]);
    const lines = await saleLines(ctx, orders);
    const skus = new Map<Id<"skus">, Doc<"skus"> | null>();
    for (const skuId of new Set([...stored.map((price) => price.skuId), ...lines.flatMap((line) => line.skuId ?? [])])) {
      skus.set(skuId, await ctx.db.get(skuId));
    }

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
      company: client.company ?? null,
      orderStats: client.orderStats ?? null,
      companyNames: names.map((row) => row.name).sort((a, b) => a.localeCompare(b)),
      storefront: storefront ? { name: storefront.name, slug: storefront.slug } : null,
      users: users
        .map((user) => ({
          _id: user._id,
          name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email,
          email: user.email,
          ordersCount: user.ordersCount,
          totalSpent: user.totalSpent,
          signedIn: user.clerkUserId !== undefined,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      contacts: [...contacts.values()],
      shipTo: [...shipTo.values()],
      prices,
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
