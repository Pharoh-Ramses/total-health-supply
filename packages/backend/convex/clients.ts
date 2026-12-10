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
import {
  applicationTypeOf,
  businessDay,
  clearHeldRenewals,
  closeLicense,
  closeRequests,
  licenseDispositions as licenseDispositionsOf,
  isHeld,
  isHeldRenewal,
  licenseDocumentV,
  licensesOf,
  MEMBERSHIP_DECLINED_RX_REASON,
  MEMBERSHIP_REVOKED_RX_REASON,
  mergeLicenses,
  oldestRequest,
  parseDocument,
  pendingRenewal,
  reopenHeld,
  requesterOf,
  revisionOf,
  rxHistoryOf,
  rxStanding,
  staffLicense,
  declineRenewal as renewalDeclined,
  verifyLicense as verifiedLicenses,
  verifyRenewal as renewalVerified,
  type License,
  type LicenseDisposition,
  type StaffLicense,
  type RxHistory,
} from "./lib/licenses";
import type { MemberMailEvent } from "./lib/memberMail";
import { countsAsSale, describeOrderStatus } from "./lib/orderStatus";
import { sameValue } from "./lib/sameValue";
import { clientCreditTermsStatusV, NET_30_DEFAULTS } from "./lib/terms";
import { clientTermsLedger } from "./lib/termsLedger";
import { scheduleStorefrontConvergence } from "./migrations";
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
      const offerChanged =
        existing.status !== fields.status ||
        existing.listsOtc !== fields.listsOtc ||
        existing.listsProviderOnly !== fields.listsProviderOnly;
      if (offerChanged) {
        const clientStorefronts = await ctx.db
          .query("storefronts")
          .withIndex("by_client", (q) => q.eq("clientId", existing._id))
          .take(64);
        for (const storefront of clientStorefronts) {
          await scheduleStorefrontConvergence(ctx, storefront._id);
        }
      }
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

/** Rx history from a client's sale lines: the orders holding a provider-only SKU. */
async function rxHistoryFromLines(ctx: QueryCtx, lines: Doc<"storefrontOrderLines">[]): Promise<RxHistory | undefined> {
  const rx = new Set<Id<"skus">>();
  for (const skuId of new Set(lines.flatMap((line) => line.skuId ?? []))) {
    if ((await ctx.db.get(skuId))?.distributionClass === "provider_only") rx.add(skuId);
  }
  return rxHistoryOf(lines, (skuId) => rx.has(skuId));
}

export async function clientRxHistory(ctx: QueryCtx, clientId: Id<"clients">): Promise<RxHistory | undefined> {
  return await rxHistoryFromLines(ctx, await saleLines(ctx, await clientOrders(ctx, clientId)));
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
  const rxHistory = await rxHistoryFromLines(ctx, lines);
  const clientChanged =
    !sameValue(client.company, summary.company) ||
    !sameValue(client.orderStats, summary.orderStats) ||
    !sameValue(client.rxHistory, rxHistory);
  const retail = await retailPrices(ctx, (await ths(ctx))?.storefront._id, latestPaidLines(lines).keys());
  const stored = await ctx.db
    .query("clientPrices")
    .withIndex("by_client", (q) => q.eq("clientId", clientId))
    .collect();
  const plan = planPrices(stored, historyPrices(lines, retail));

  if (apply) {
    if (clientChanged) await ctx.db.patch(clientId, { company: summary.company, orderStats: summary.orderStats, rxHistory });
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

export async function pendingJoinPractices(ctx: QueryCtx, verifiedEmail: string | null) {
  if (!verifiedEmail) return [];
  const links = await linksFor(ctx, verifiedEmail);
  const practices: Array<{ clientId: Id<"clients">; name: string; requestedAt: number }> = [];
  for (const link of links) {
    if (link.status.kind !== "requested") continue;
    const client = await ctx.db.get(link.clientId);
    if (!client || client.membership?.status !== "approved") continue;
    practices.push({ clientId: client._id, name: client.name, requestedAt: link.status.at });
  }
  return practices.sort((a, b) => a.requestedAt - b.requestedAt || a.name.localeCompare(b.name));
}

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
    if (!isStaffEmail(email)) {
      await ctx.scheduler.runAfter(0, internal.memberMail.send, {
        event: {
          kind: "join_approved",
          to: email,
          clientName: client.name,
        },
      });
    }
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
const DECISION_REASON_MAX = 500;

/**
 * Staff answer a pending membership. Declining also closes its open Rx
 * requests, and approving a declined membership reopens the requests that
 * decline closed. The result names both. Deciding the same way twice with the
 * same reason/note changes nothing.
 */
export const decideMembership = internalMutation({
  args: {
    actor: actorV,
    clientId: v.id("clients"),
    decision: v.union(v.literal("approve"), v.literal("decline")),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, { actor, clientId, decision, reason }) => {
    const trimmed = reason?.trim() || undefined;
    if (trimmed && trimmed.length > DECISION_REASON_MAX) {
      refuse("invalid_reason", `Keep the note under ${DECISION_REASON_MAX} characters.`);
    }
    const client = await ctx.db.get(clientId);
    if (!client) refuse("not_found", "Client not found.");
    if (!client.membership) refuse("no_membership", `${client.name} has no membership.`);

    const at = Date.now();
    const licenses = licensesOf(client);
    const was = client.membership.status;
    const closed =
      decision === "decline"
        ? closeRequests(licenses, { at, by: actor.userId }, was === "approved" ? MEMBERSHIP_REVOKED_RX_REASON : MEMBERSHIP_DECLINED_RX_REASON)
        : null;
    const reopened =
      decision === "approve" && was === "declined"
        ? reopenHeld(
            licenses,
            licenses.filter((license) => isHeld(license) || isHeldRenewal(license)).map((license) => license.state),
            at,
            (held) => requesterOf(held) ?? client.signup?.email ?? actor.userId,
          )
        : null;
    const cleared = decision === "approve" && was !== "declined" ? clearHeldRenewals(licenses) : null;
    const changed = closed ?? reopened;
    if (changed) await saveLicenses(ctx, clientId, changed.licenses);
    else if (cleared) await saveLicenses(ctx, clientId, cleared);
    const result = { rxClosed: closed?.states ?? [], rxReopened: reopened?.states ?? [] };

    const targetStatus = DECIDED[decision];
    if (client.membership.status === targetStatus) {
      if (client.membership.status === "approved") {
        if (client.membership.note === trimmed) return result;
        await ctx.db.patch(clientId, {
          membership: {
            status: "approved",
            approvedAt: client.membership.approvedAt,
            basis: client.membership.basis,
            by: actor.userId,
            ...(trimmed ? { note: trimmed } : {}),
          },
        });
        return result;
      }
      if (client.membership.status === "declined") {
        if (client.membership.reason === trimmed) return result;
        await ctx.db.patch(clientId, {
          membership: {
            status: "declined",
            declinedAt: client.membership.declinedAt,
            by: actor.userId,
            ...(trimmed ? { reason: trimmed } : {}),
          },
        });
        return result;
      }
    }

    const rxApproved = rxStanding(licensesOf(client), undefined, businessDay(at)).approved;
    await ctx.db.patch(clientId, {
      membership:
        decision === "approve"
          ? {
              status: "approved",
              approvedAt: at,
              basis: "staff",
              by: actor.userId,
              ...(trimmed ? { note: trimmed } : {}),
            }
          : {
              status: "declined",
              declinedAt: at,
              by: actor.userId,
              ...(trimmed ? { reason: trimmed } : {}),
            },
    });
    const recipient = client.signup?.email ?? client.contactEmail ?? client.company?.email;
    if (recipient && !isStaffEmail(recipient)) {
      const contactName = client.signup?.contactName;
      await ctx.scheduler.runAfter(0, internal.memberMail.send, {
        event:
          decision === "approve"
            ? {
                kind: "membership_approved",
                to: recipient,
                clientName: client.name,
                ...(contactName ? { contactName } : {}),
                ...(rxApproved.length > 0 ? { rxApproved } : {}),
                ...(result.rxReopened.length > 0 ? { rxReopened: result.rxReopened } : {}),
              }
            : {
                kind: "membership_declined",
                to: recipient,
                clientName: client.name,
                ...(contactName ? { contactName } : {}),
                ...(trimmed ? { reason: trimmed } : {}),
                ...(result.rxClosed.length > 0 ? { rxClosed: result.rxClosed } : {}),
              },
      });
    }
    return result;
  },
});

const TERMS_NOTE_MAX = 500;

/**
 * Staff enable, edit, pause, or revoke a client's Net 30 payment terms and
 * credit limit. Defaults come from `NET_30_DEFAULTS` in `convex/lib/terms.ts`.
 */
export const setCreditTerms = internalMutation({
  args: {
    actor: actorV,
    clientId: v.id("clients"),
    status: clientCreditTermsStatusV,
    limitCents: v.optional(v.number()),
    netDays: v.optional(v.number()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { actor, clientId, status, limitCents, netDays, note }) => {
    const client = await requireClient(ctx, clientId);
    if (status === "active" && client.membership?.status !== "approved") {
      refuse("no_membership", `${client.name} needs an approved membership before Net 30 terms can be enabled.`);
    }
    const resolvedLimit = limitCents ?? client.creditTerms?.limitCents ?? NET_30_DEFAULTS.defaultLimitCents;
    if (
      !Number.isSafeInteger(resolvedLimit) ||
      resolvedLimit < NET_30_DEFAULTS.minLimitCents ||
      resolvedLimit > NET_30_DEFAULTS.maxLimitCents
    ) {
      refuse(
        "invalid_limit",
        `Credit limit must be between $${(NET_30_DEFAULTS.minLimitCents / 100).toLocaleString()} and $${(NET_30_DEFAULTS.maxLimitCents / 100).toLocaleString()}.`,
      );
    }
    const resolvedNetDays = netDays ?? client.creditTerms?.netDays ?? NET_30_DEFAULTS.netDays;
    if (
      !Number.isSafeInteger(resolvedNetDays) ||
      resolvedNetDays < NET_30_DEFAULTS.minNetDays ||
      resolvedNetDays > NET_30_DEFAULTS.maxNetDays
    ) {
      refuse(
        "invalid_net_days",
        `Net days must be a whole number from ${NET_30_DEFAULTS.minNetDays} to ${NET_30_DEFAULTS.maxNetDays}.`,
      );
    }
    const trimmed = note?.trim() || undefined;
    if (trimmed && trimmed.length > TERMS_NOTE_MAX) {
      refuse("invalid_note", `Keep the note under ${TERMS_NOTE_MAX} characters.`);
    }
    const next = {
      status,
      kind: NET_30_DEFAULTS.kind,
      netDays: resolvedNetDays,
      limitCents: resolvedLimit,
      updatedAt: Date.now(),
      updatedBy: actor.userId,
      ...(trimmed ? { note: trimmed } : {}),
    };
    await ctx.db.patch(clientId, { creditTerms: next });
    return next;
  },
});

/** The one writer of `licenses`, so `rxRequestedAt` always matches them. */
export async function saveLicenses(ctx: MutationCtx, clientId: Id<"clients">, licenses: License[]) {
  await ctx.db.patch(clientId, { licenses, rxRequestedAt: oldestRequest(licenses) });
}

/** Mails each of the client's users about its Rx approval, or the signup contact while it has none. */
export async function mailRx(
  ctx: MutationCtx,
  client: Doc<"clients">,
  event: (to: string, contactName: string | undefined) => MemberMailEvent,
) {
  const users = (await clientUsers(ctx, client._id)).map((user) => ({
    email: user.email,
    name: user.email === client.signup?.email ? client.signup.contactName : user.name !== user.email ? user.name : undefined,
  }));
  const fallback = client.signup?.email ?? client.contactEmail ?? client.company?.email;
  const recipients = users.length > 0 ? users : fallback ? [{ email: fallback, name: client.signup?.contactName }] : [];
  for (const { email, name } of recipients) {
    if (!isStaffEmail(email)) await ctx.scheduler.runAfter(0, internal.memberMail.send, { event: event(email, name) });
  }
}

async function requireClient(ctx: MutationCtx, clientId: Id<"clients">): Promise<Doc<"clients">> {
  const client = await ctx.db.get(clientId);
  if (!client) refuse("not_found", "Client not found.");
  return client;
}

export const greeted = (contactName: string | undefined) => (contactName ? { contactName } : {});

/**
 * Staff verify a requested license, or add one they collected by phone or
 * email, which approves the client for Rx in that state. Verifying a state
 * that already has a license replaces it. Repeating it changes nothing.
 */
export const verifyLicense = internalMutation({
  args: {
    actor: actorV,
    clientId: v.id("clients"),
    state: v.string(),
    number: v.string(),
    practitioner: v.optional(v.string()),
    expiresOn: v.string(),
    note: v.optional(v.string()),
    document: v.optional(licenseDocumentV),
    /** The state's license `revision` that staff reviewed, or null when it had none. */
    reviewedAt: v.union(v.number(), v.null()),
  },
  handler: async (ctx, { actor, clientId, document, ...input }) => {
    const client = await requireClient(ctx, clientId);
    const at = Date.now();
    const existing = licensesOf(client);
    const changed = verifiedLicenses(
      existing,
      { ...input, ...(document ? { document: parseDocument(document, { kind: "staff" }) } : {}) },
      { at, by: actor.userId },
      businessDay(at),
    );
    if (!changed) {
      const current = existing.find((row) => row.state === input.state.trim().toUpperCase());
      return current ? { revision: revisionOf(current) } : null;
    }
    await saveLicenses(ctx, clientId, changed.licenses);
    const { state, review } = changed.license;
    await mailRx(ctx, client, (to, contactName) => ({
      kind: "rx_approved",
      to,
      clientName: client.name,
      ...greeted(contactName),
      state,
      expiresOn: review.expiresOn,
      membershipApproved: client.membership?.status === "approved",
    }));
    return { revision: revisionOf(changed.license) };
  },
});

async function closeRx(
  ctx: MutationCtx,
  { actor, clientId, ...close }: { actor: Actor; clientId: Id<"clients">; state: string; reason: string; reviewedAt: number },
  status: "declined" | "revoked",
) {
  const client = await requireClient(ctx, clientId);
  const existing = licensesOf(client);
  const changed = closeLicense(existing, { status, ...close }, { at: Date.now(), by: actor.userId });
  if (!changed) {
    const current = existing.find((row) => row.state === close.state.trim().toUpperCase());
    return current ? { revision: revisionOf(current) } : null;
  }
  await saveLicenses(ctx, clientId, changed.licenses);
  const closed = changed.license.review as { reason: string };
  await mailRx(ctx, client, (to, contactName) => ({
    kind: status === "declined" ? "rx_declined" : "rx_revoked",
    to,
    clientName: client.name,
    ...greeted(contactName),
    state: changed.license.state,
    reason: closed.reason,
  }));
  return { revision: revisionOf(changed.license) };
}

const closeArgs = {
  actor: actorV,
  clientId: v.id("clients"),
  state: v.string(),
  reason: v.string(),
  /** The state's license `revision` that staff reviewed. */
  reviewedAt: v.number(),
};

/** Staff decline an open Rx request with a reason the client reads. */
export const declineLicense = internalMutation({
  args: closeArgs,
  handler: async (ctx, args) => await closeRx(ctx, args, "declined"),
});

/** Staff end a verified license with a reason the client reads. Rx approval for that state ends at once. */
export const revokeLicense = internalMutation({
  args: closeArgs,
  handler: async (ctx, args) => await closeRx(ctx, args, "revoked"),
});

/**
 * Staff verify a pending renewal with a new expiry. The renewed credential and
 * document become the license, and the approval it replaces goes into history.
 * Repeating it changes nothing.
 */
export const verifyRenewal = internalMutation({
  args: {
    actor: actorV,
    clientId: v.id("clients"),
    state: v.string(),
    expiresOn: v.string(),
    note: v.optional(v.string()),
    /** Corrects the number the shopper sent. */
    number: v.optional(v.string()),
    /** The state's license `revision` that staff reviewed. */
    reviewedAt: v.number(),
  },
  handler: async (ctx, { actor, clientId, ...input }) => {
    const client = await requireClient(ctx, clientId);
    const at = Date.now();
    const existing = licensesOf(client);
    const changed = renewalVerified(existing, input, { at, by: actor.userId }, businessDay(at));
    if (!changed) {
      const current = existing.find((row) => row.state === input.state.trim().toUpperCase());
      return current ? { revision: revisionOf(current) } : null;
    }
    await saveLicenses(ctx, clientId, changed.licenses);
    const { state, review } = changed.license;
    await mailRx(ctx, client, (to, contactName) => ({
      kind: "rx_renewal_verified",
      to,
      clientName: client.name,
      ...greeted(contactName),
      state,
      expiresOn: review.expiresOn,
      membershipApproved: client.membership?.status === "approved",
    }));
    return { revision: revisionOf(changed.license) };
  },
});

/** Staff decline a pending renewal with a reason the client reads. The current approval runs to its expiry. */
export const declineRenewal = internalMutation({
  args: closeArgs,
  handler: async (ctx, { actor, clientId, ...input }) => {
    const client = await requireClient(ctx, clientId);
    const at = Date.now();
    const existing = licensesOf(client);
    const changed = renewalDeclined(existing, input, { at, by: actor.userId });
    if (!changed) {
      const current = existing.find((row) => row.state === input.state.trim().toUpperCase());
      return current ? { revision: revisionOf(current) } : null;
    }
    await saveLicenses(ctx, clientId, changed.licenses);
    const { state, review, renewal } = changed.license;
    await mailRx(ctx, client, (to, contactName) => ({
      kind: "rx_renewal_declined",
      to,
      clientName: client.name,
      ...greeted(contactName),
      state,
      reason: renewal!.declined!.reason,
      expiresOn: review.expiresOn,
      stillCurrent: review.expiresOn >= businessDay(at),
      membershipApproved: client.membership?.status === "approved",
    }));
    return { revision: revisionOf(changed.license) };
  },
});

export const closePriceRequest = internalMutation({
  args: { actor: actorV, requestId: v.id("priceRequests") },
  handler: async (ctx, { actor, requestId }) => {
    const request = await ctx.db.get(requestId);
    if (!request) refuse("not_found", "Price request not found.");
    if (request.status.kind === "closed") return null;
    const prices = await Promise.all(
      request.skuIds.map((skuId) =>
        ctx.db
          .query("clientPrices")
          .withIndex("by_client_sku", (q) => q.eq("clientId", request.clientId).eq("skuId", skuId))
          .unique(),
      ),
    );
    if (prices.some((price) => !price || termsOf(price).kind === "retail")) {
      refuse("incomplete_pricing", "Set a negotiated price for every requested product before marking the request priced.");
    }
    await ctx.db.patch(requestId, { status: { kind: "closed", at: Date.now(), by: actor.userId } });
    const client = await ctx.db.get(request.clientId);
    if (client?.membership?.status === "approved" && !isStaffEmail(request.requestedBy)) {
      await ctx.scheduler.runAfter(0, internal.memberMail.send, {
        event: {
          kind: "pricing_ready",
          to: request.requestedBy,
          clientName: client.name,
          skuCount: request.skuIds.length,
        },
      });
    }
    return null;
  },
});

export const mergeIntoExisting = internalMutation({
  args: {
    actor: actorV,
    pendingClientId: v.id("clients"),
    targetClientId: v.id("clients"),
    /** One answer per state both clients hold a license for, from `licenseDispositions`. */
    licenseChoices: v.array(
      v.object({
        state: v.string(),
        keep: v.union(v.literal("pending"), v.literal("target")),
        pendingRevision: v.number(),
        targetRevision: v.number(),
      }),
    ),
  },
  handler: async (ctx, { actor, pendingClientId, targetClientId, licenseChoices }) => {
    if (pendingClientId === targetClientId) {
      refuse("same_client", "Choose a different client to merge into.");
    }
    const [pending, target] = await Promise.all([ctx.db.get(pendingClientId), ctx.db.get(targetClientId)]);
    if (!pending) refuse("not_found", "Pending client not found.");
    if (!target) refuse("not_found", "Target client not found.");
    if (pending.membership?.status === "approved") {
      refuse("already_approved", `${pending.name} already has an approved membership.`);
    }
    if (target.membership?.status !== "approved") {
      refuse("no_membership", `${target.name} has no approved membership.`);
    }
    // Every license moves, decided or not, so linking never drops staff's Rx work.
    const moving = licensesOf(pending);
    const mergedLicenses = mergeLicenses(moving, licensesOf(target), licenseChoices);

    const pendingLinks = await ctx.db
      .query("clientUserLinks")
      .withIndex("by_client", (q) => q.eq("clientId", pendingClientId))
      .collect();
    const linkedEmails = [
      ...new Set(
        pendingLinks
          .filter((row) => row.status.kind === "linked" && !isStaffEmail(row.email))
          .map((row) => row.email),
      ),
    ];
    const newlyLinkedEmails: string[] = [];
    for (const email of linkedEmails) {
      const existingTargetLinks = await linksFor(ctx, email);
      const alreadyLinked = existingTargetLinks.some(
        (row) => row.clientId === targetClientId && row.status.kind === "linked",
      );
      await linkEmail(ctx, actor, targetClientId, email, "staff");
      if (!alreadyLinked) newlyLinkedEmails.push(email);
    }

    const [pendingSaved, targetSaved] = await Promise.all([
      ctx.db
        .query("savedProducts")
        .withIndex("by_client", (q) => q.eq("clientId", pendingClientId))
        .collect(),
      ctx.db
        .query("savedProducts")
        .withIndex("by_client", (q) => q.eq("clientId", targetClientId))
        .collect(),
    ]);
    const targetSkuIds = new Set(targetSaved.map((row) => row.skuId));
    for (const row of pendingSaved) {
      if (!targetSkuIds.has(row.skuId)) {
        await ctx.db.insert("savedProducts", {
          clientId: targetClientId,
          skuId: row.skuId,
          savedAt: row.savedAt,
          savedBy: row.savedBy,
        });
        targetSkuIds.add(row.skuId);
      }
      await ctx.db.delete(row._id);
    }

    const pendingRequests = await ctx.db
      .query("priceRequests")
      .withIndex("by_client", (q) => q.eq("clientId", pendingClientId))
      .collect();
    let targetOpen = await openPriceRequest(ctx, targetClientId);
    for (const req of pendingRequests) {
      if (req.status.kind !== "open") continue;
      if (targetOpen) {
        const mergedSkus = [...targetOpen.skuIds];
        const held = new Set(mergedSkus);
        for (const skuId of req.skuIds) {
          if (!held.has(skuId)) {
            held.add(skuId);
            mergedSkus.push(skuId);
          }
        }
        if (mergedSkus.length !== targetOpen.skuIds.length) {
          await ctx.db.patch(targetOpen._id, { skuIds: mergedSkus });
          targetOpen = { ...targetOpen, skuIds: mergedSkus };
        }
        await ctx.db.delete(req._id);
      } else {
        await ctx.db.patch(req._id, { clientId: targetClientId });
        targetOpen = { ...req, clientId: targetClientId };
      }
    }

    const [firstOrder, firstStorefront] = await Promise.all([
      ctx.db
        .query("storefrontOrders")
        .withIndex("by_client_created", (q) => q.eq("clientId", pendingClientId))
        .first(),
      ctx.db
        .query("storefronts")
        .withIndex("by_client", (q) => q.eq("clientId", pendingClientId))
        .first(),
    ]);

    const now = Date.now();
    if (moving.length > 0) await saveLicenses(ctx, targetClientId, mergedLicenses);

    let deletedPending: boolean;
    if (!firstOrder && !firstStorefront) {
      for (const link of pendingLinks) await ctx.db.delete(link._id);
      const [companyNames, remainingRequests, pendingPrices] = await Promise.all([
        ctx.db
          .query("clientCompanyNames")
          .withIndex("by_client", (q) => q.eq("clientId", pendingClientId))
          .collect(),
        ctx.db
          .query("priceRequests")
          .withIndex("by_client", (q) => q.eq("clientId", pendingClientId))
          .collect(),
        ctx.db
          .query("clientPrices")
          .withIndex("by_client", (q) => q.eq("clientId", pendingClientId))
          .collect(),
      ]);
      for (const row of companyNames) await ctx.db.delete(row._id);
      for (const req of remainingRequests) await ctx.db.delete(req._id);
      for (const price of pendingPrices) await ctx.db.delete(price._id);
      await ctx.db.delete(pendingClientId);
      deletedPending = true;
    } else {
      for (const link of pendingLinks) {
        if (link.status.kind === "linked") {
          await ctx.db.patch(link._id, { status: { kind: "removed", at: now, by: actor.userId } });
        }
      }
      if (moving.length > 0) await saveLicenses(ctx, pendingClientId, []);
      const mergedReason = `Merged into ${target.name}`;
      if (pending.membership?.status !== "declined" || pending.membership.reason !== mergedReason) {
        await ctx.db.patch(pendingClientId, {
          membership: {
            status: "declined",
            declinedAt: now,
            by: actor.userId,
            reason: mergedReason,
          },
        });
      }
      deletedPending = false;
    }

    for (const email of newlyLinkedEmails) {
      await ctx.scheduler.runAfter(0, internal.memberMail.send, {
        event: {
          kind: "join_approved",
          to: email,
          clientName: target.name,
        },
      });
    }

    return { mergedInto: targetClientId, deletedPending };
  },
});

/**
 * What linking a pending client to `targetClientId` would do with each of its
 * licenses. Staff answer every conflict, and `mergeIntoExisting` takes the
 * answers with the revisions shown here.
 */
export const licenseDispositions = staffQuery({
  args: { pendingClientId: v.id("clients"), targetClientId: v.id("clients") },
  handler: async (ctx, { pendingClientId, targetClientId }): Promise<LicenseDisposition<StaffLicense>[]> => {
    const [pending, target] = await Promise.all([ctx.db.get(pendingClientId), ctx.db.get(targetClientId)]);
    if (!pending || !target) return [];
    return licenseDispositionsOf(licensesOf(pending), licensesOf(target), businessDay(Date.now())).map((disposition) =>
      disposition.kind === "moves"
        ? { ...disposition, moving: staffLicense(disposition.moving) }
        : { ...disposition, pending: staffLicense(disposition.pending), target: staffLicense(disposition.target) },
    );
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
  const address = client.company?.address ?? client.signup?.address;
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
  return held ? { _id: held._id, name: held.name, canMerge: held.membership?.status === "approved" } : null;
}

type Contact = { name: string | null; email: string; phone: string | null };

async function contactFor(
  ctx: QueryCtx,
  email: string,
  fallbackPhone: string | null,
  fallbackName: string | null = null,
): Promise<Contact> {
  const customer = await thsCustomerByEmail(ctx, email);
  return {
    name: (customer && customerName(customer)) || fallbackName?.trim() || null,
    email,
    phone: customer?.billing?.phone?.trim() || fallbackPhone,
  };
}

/** Each request and each renewal that waits on staff, with when it arrived and who sent it. */
function rxRequestsOf(client: Doc<"clients">) {
  return licensesOf(client).flatMap((license) => {
    const renewal = pendingRenewal(license);
    const sent =
      license.review.status === "requested"
        ? { request: "new" as const, at: license.review.at, by: license.review.by }
        : renewal
          ? { request: "renewal" as const, at: renewal.at, by: renewal.by }
          : null;
    return sent ? [{ request: sent.request, license: { ...staffLicense(license), requestedAt: sent.at, requestedBy: sent.by } }] : [];
  });
}

/** Every decision waiting on staff, oldest first, with who to call about it. */
export const reviewQueue = staffQuery({
  args: {},
  handler: async (ctx) => {
    const [pending, open, requestedLinks, rxClients] = await Promise.all([
      ctx.db
        .query("clients")
        .withIndex("by_membership", (q) => q.eq("membership.status", "pending"))
        .collect(),
      ctx.db
        .query("priceRequests")
        .withIndex("by_status", (q) => q.eq("status.kind", "open"))
        .collect(),
      ctx.db
        .query("clientUserLinks")
        .withIndex("by_status", (q) => q.eq("status.kind", "requested"))
        .collect(),
      ctx.db
        .query("clients")
        .withIndex("by_rx_requested", (q) => q.gt("rxRequestedAt", 0))
        .collect(),
    ]);
    const today = businessDay(Date.now());
    const openByClient = new Set(open.map((request) => request.clientId));
    const memberships = await Promise.all(
      pending.map(async (client) => {
        const [duplicate, salesperson, savedRows, contact] = await Promise.all([
          possibleDuplicateOf(ctx, client),
          client.signup?.salespersonId ? ctx.db.get(client.signup.salespersonId) : null,
          ctx.db
            .query("savedProducts")
            .withIndex("by_client", (q) => q.eq("clientId", client._id))
            .collect(),
          client.signup
            ? contactFor(ctx, client.signup.email, client.signup.phone, client.signup.contactName ?? null)
            : client.contactEmail
              ? contactFor(ctx, client.contactEmail, null)
              : Promise.resolve(null),
        ]);
        const at = client.membership?.status === "pending" ? client.membership.requestedAt : client._creationTime;
        const licenses = licensesOf(client);
        return {
          kind: "membership" as const,
          clientId: client._id,
          clientName: client.name,
          at,
          place: place(client),
          license: client.signup ? { number: client.signup.licenseNumber, state: client.signup.licenseState } : null,
          possibleDuplicateOf: duplicate,
          contact,
          address: client.signup?.address ?? null,
          referral: client.signup?.referral ?? null,
          salesperson: salesperson ? { _id: salesperson._id, name: salesperson.name } : null,
          savedCount: savedRows.length,
          hasOpenPriceRequest: openByClient.has(client._id),
          applicationType: applicationTypeOf(licenses, at, today),
          /** Every license on the application, decided or not. */
          licenses: licenses.map(staffLicense),
          rxHistory: client.rxHistory ?? null,
        };
      }),
    );
    const rx = await Promise.all(
      rxClients
        .filter((client) => client.membership?.status !== "pending")
        .flatMap((client) =>
          rxRequestsOf(client).map(async ({ request, license }) => ({
            kind: "rx_request" as const,
            /** A renewal's license is the current approval, with the renewed credential on `license.renewal`. */
            request,
            clientId: client._id,
            clientName: client.name,
            at: license.requestedAt,
            place: place(client),
            membershipStatus: client.membership?.status ?? null,
            license,
            /** The practice's decided licenses in other states, so staff see a revocation next to the new request. */
            otherLicenses: licensesOf(client)
              .filter((other) => other.state !== license.state && other.review.status !== "requested")
              .map(staffLicense),
            rxHistory: client.rxHistory ?? null,
            contact: await contactFor(
              ctx,
              license.requestedBy,
              client.signup?.phone ?? null,
              client.signup?.email === license.requestedBy ? (client.signup.contactName ?? null) : null,
            ),
          })),
        ),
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
          membershipStatus: client?.membership?.status ?? null,
          contact: await contactFor(
            ctx,
            request.requestedBy,
            client?.signup?.phone ?? null,
            client?.signup?.email === request.requestedBy ? (client.signup.contactName ?? null) : null,
          ),
        };
      }),
    );
    const joinRequests = (
      await Promise.all(
        requestedLinks.map(async (link) => {
          if (link.status.kind !== "requested") return null;
          const client = await ctx.db.get(link.clientId);
          if (!client || client.membership?.status !== "approved") return null;
          return {
            kind: "join_request" as const,
            clientId: client._id,
            clientName: client.name,
            email: link.email,
            at: link.status.at,
            place: place(client),
            contact: await contactFor(ctx, link.email, null),
          };
        }),
      )
    ).filter((item): item is NonNullable<typeof item> => item !== null);
    return [...memberships, ...pricing, ...joinRequests, ...rx].sort((a, b) => a.at - b.at);
  },
});

export const directory = staffQuery({
  args: {},
  handler: async (ctx) => {
    const clients = await ctx.db.query("clients").collect();
    const today = businessDay(Date.now());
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
        const rx = rxStanding(licensesOf(client), client.rxHistory, today);
        return {
          _id: client._id,
          name: client.name,
          slug: client.slug,
          place: place(client),
          phone: rx.todo === "add_license" ? await contactPhone(ctx, client) : null,
          companyNames: names.map((row) => row.name),
          membership: client.membership ?? null,
          storefront: storefront
            ? { _id: storefront._id, name: storefront.name, slug: storefront.slug }
            : null,
          users: users.length,
          requests: requests.length,
          orderCount: client.orderStats?.orderCount ?? 0,
          totalSpent: client.orderStats?.totalSpent ?? 0,
          lastOrderAt: client.orderStats?.lastOrderAt ?? null,
          negotiatedPrices: prices.filter((row) => termsOf(row).kind !== "retail").length,
          openPriceRequest: openRequest !== null,
          rx,
          creditTermsStatus: client.creditTerms?.status ?? null,
        };
      }),
    );
    return rows.sort((a, b) => (b.lastOrderAt ?? 0) - (a.lastOrderAt ?? 0) || a.name.localeCompare(b.name));
  },
});

/** A number staff can call: the signup phone, else the newest order's billing phone. */
async function contactPhone(ctx: QueryCtx, client: Doc<"clients">): Promise<string | null> {
  const signup = client.signup?.phone?.trim();
  if (signup) return signup;
  const latest = await ctx.db
    .query("storefrontOrders")
    .withIndex("by_client_created", (q) => q.eq("clientId", client._id))
    .order("desc")
    .first();
  return latest?.billing.phone?.trim() || null;
}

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

    const today = businessDay(Date.now());
    const termsLedger = await clientTermsLedger(ctx, client._id, today);

    return {
      _id: client._id,
      name: client.name,
      slug: client.slug,
      status: client.status,
      membership: client.membership ?? null,
      signup: client.signup ? { ...client.signup, salesperson: salesperson ? { _id: salesperson._id, name: salesperson.name } : null } : null,
      possibleDuplicateOf: duplicate,
      rx: {
        standing: rxStanding(licensesOf(client), client.rxHistory, today),
        licenses: licensesOf(client).map(staffLicense),
      },
      creditTerms: {
        defaults: {
          netDays: NET_30_DEFAULTS.netDays,
          limitCents: NET_30_DEFAULTS.defaultLimitCents,
        },
        terms: client.creditTerms ?? null,
        ledger: {
          unpaidCents: termsLedger.unpaidCents,
          pastDueCount: termsLedger.pastDueCount,
          openOrderCount: termsLedger.openOrderCount,
          availableCents: client.creditTerms
            ? Math.max(0, client.creditTerms.limitCents - termsLedger.unpaidCents)
            : 0,
          openOrders: termsLedger.openOrders,
        },
      },
      company: client.company ?? null,
      orderStats: client.orderStats ?? null,
      companyNames: names.map((row) => row.name).sort((a, b) => a.localeCompare(b)),
      storefront: storefront
        ? { _id: storefront._id, name: storefront.name, slug: storefront.slug }
        : null,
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
