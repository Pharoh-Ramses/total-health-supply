import { v, type Infer } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import { countsAsSale } from "./orderStatus";
import { sameValue } from "./sameValue";

export const membershipV = v.union(
  v.object({
    status: v.literal("approved"),
    approvedAt: v.number(),
    basis: v.union(v.literal("order_history"), v.literal("staff")),
    by: v.optional(v.string()),
    note: v.optional(v.string()),
  }),
  v.object({ status: v.literal("pending"), requestedAt: v.number() }),
  v.object({
    status: v.literal("declined"),
    declinedAt: v.number(),
    by: v.optional(v.string()),
    reason: v.optional(v.string()),
  }),
);
export type Membership = Infer<typeof membershipV>;

/** One staff decision per (email, client). `removed` outranks order history, so history never re-adds a removed person. */
export const clientUserLinkStatusV = v.union(
  v.object({ kind: v.literal("requested"), at: v.number() }),
  v.object({
    kind: v.literal("linked"),
    at: v.number(),
    by: v.string(),
    via: v.union(v.literal("invite"), v.literal("request"), v.literal("staff"), v.literal("signup")),
  }),
  v.object({ kind: v.literal("declined"), at: v.number(), by: v.string() }),
  v.object({ kind: v.literal("removed"), at: v.number(), by: v.string() }),
);
export type ClientUserLinkStatus = Infer<typeof clientUserLinkStatusV>;
export type LinkVia = Extract<ClientUserLinkStatus, { kind: "linked" }>["via"];

export type ClientMembership<C> = { clientId: C } & (
  | { via: LinkVia; at: number }
  | { via: "order_history"; at: null }
);

/**
 * The clients a person orders for, most recently linked first, then their
 * order-history client unless staff removed them from it. `links` are the
 * person's own link rows. Staff are never client users.
 */
export function membershipsOf<C>(
  person: { email: string; historyClientId: C | undefined },
  links: ReadonlyArray<{ clientId: C; status: ClientUserLinkStatus }>,
): ClientMembership<C>[] {
  if (isStaffEmail(person.email)) return [];
  const linked: ClientMembership<C>[] = links
    .flatMap((row) => (row.status.kind === "linked" ? [{ clientId: row.clientId, via: row.status.via, at: row.status.at }] : []))
    .sort((a, b) => b.at - a.at);
  const history = person.historyClientId;
  const decided = links.some(
    (row) => row.clientId === history && (row.status.kind === "linked" || row.status.kind === "removed"),
  );
  if (history === undefined || decided) return linked;
  return [...linked, { clientId: history, via: "order_history", at: null }];
}

export const companyAddressV = v.object({
  address1: v.string(),
  address2: v.optional(v.string()),
  city: v.string(),
  state: v.string(),
  postcode: v.string(),
  country: v.string(),
});

export const clientCompanyV = v.object({
  phone: v.optional(v.string()),
  email: v.optional(v.string()),
  address: v.optional(companyAddressV),
});
export type ClientCompany = Infer<typeof clientCompanyV>;

export const referralSourceV = v.union(
  v.literal("search"),
  v.literal("social"),
  v.literal("colleague"),
  v.literal("salesperson"),
  v.literal("event"),
  v.literal("other"),
);
export type ReferralSource = Infer<typeof referralSourceV>;

/** What the practice told us when it joined. Order history never rewrites it. */
export const clientSignupV = v.object({
  at: v.number(),
  /** The joining person's verified email. */
  email: v.string(),
  contactName: v.optional(v.string()),
  licenseNumber: v.string(),
  /** Two-letter US state code. */
  licenseState: v.string(),
  phone: v.string(),
  address: companyAddressV,
  referral: v.object({ source: referralSourceV, detail: v.optional(v.string()) }),
  salespersonId: v.optional(v.id("salespeople")),
});
export type ClientSignup = Infer<typeof clientSignupV>;

export const orderStatsV = v.object({
  orderCount: v.number(),
  totalSpent: v.number(),
  firstOrderAt: v.number(),
  lastOrderAt: v.number(),
});
export type OrderStats = Infer<typeof orderStatsV>;

export const clientPriceBasisV = v.union(
  v.object({
    kind: v.literal("order_history"),
    orderId: v.id("storefrontOrders"),
    orderedAt: v.number(),
    retailPrice: v.number(),
  }),
  v.object({ kind: v.literal("staff"), setAt: v.number() }),
);
export type ClientPriceBasis = Infer<typeof clientPriceBasisV>;

export const clientPriceV = v.union(
  v.object({ clientId: v.id("clients"), skuId: v.id("skus"), unitPrice: v.number(), basis: clientPriceBasisV }),
  v.object({ clientId: v.id("clients"), skuId: v.id("skus"), basis: v.object({ kind: v.literal("retail"), setAt: v.number() }) }),
);

/** What a client pays for one SKU. A `retail` row is staff deciding the client pays retail, so history never re-adds a price. */
export type ClientPriceTerms =
  | (Extract<ClientPriceBasis, { kind: "order_history" }> & { unitPrice: number })
  | { kind: "staff"; unitPrice: number; setAt: number }
  | { kind: "retail"; setAt: number };

export function termsOf(row: Doc<"clientPrices">): ClientPriceTerms {
  if (!("unitPrice" in row)) return { kind: "retail", setAt: row.basis.setAt };
  return { ...row.basis, unitPrice: row.unitPrice };
}

export type CompanyKey = string & { readonly __brand: "CompanyKey" };

const LEGAL_SUFFIXES = new Set(["llc", "inc", "pllc", "pc", "ltd", "corp"]);

export function companyKey(name: string | undefined): CompanyKey | null {
  const words = (name ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length > 0 && LEGAL_SUFFIXES.has(words[words.length - 1])) words.pop();
  const key = words.join("");
  return key === "" ? null : (key as CompanyKey);
}

export function isStaffEmail(email: string | undefined): boolean {
  return (email ?? "").trim().toLowerCase().endsWith("@totalhealth.supply");
}

export type EmailDomain = string & { readonly __brand: "EmailDomain" };

export const FREE_MAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "ymail.com",
  "rocketmail.com",
  "outlook.com",
  "hotmail.com",
  "hotmail.co.uk",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "comcast.net",
  "att.net",
  "sbcglobal.net",
  "verizon.net",
  "cox.net",
  "charter.net",
  "bellsouth.net",
  "earthlink.net",
  "protonmail.com",
  "proton.me",
  "gmx.com",
  "mail.com",
  "zoho.com",
  "yahoo.co.uk",
  "rogers.com",
]);

/** A client's corporate domain. Free-mail providers and totalhealth.supply name no client. */
export function emailDomain(email: string): EmailDomain | null {
  const normalized = email.trim().toLowerCase();
  const match = /^([^@\s]+)@([^@\s]+\.[^@\s]+)$/.exec(normalized);
  if (!match) return null;
  const domain = match[2];
  if (domain === "totalhealth.supply" || FREE_MAIL_DOMAINS.has(domain)) return null;
  return domain as EmailDomain;
}

export type ClientChoice<C> =
  | { kind: "none" }
  | { kind: "join"; clientId: C; key: CompanyKey; name: string }
  | { kind: "create"; key: CompanyKey; name: string };

/** Which client an order belongs to. Only a sale creates a client; any order joins one. */
export function chooseClient<C>(
  order: { status: string; company: string | undefined },
  clientForKey: (key: CompanyKey) => C | undefined,
): ClientChoice<C> {
  const key = companyKey(order.company);
  if (key === null) return { kind: "none" };
  const name = (order.company ?? "").trim();
  const clientId = clientForKey(key);
  if (clientId !== undefined) return { kind: "join", clientId, key, name };
  return countsAsSale(order.status) ? { kind: "create", key, name } : { kind: "none" };
}

export function clientOfCustomer<C>(
  email: string,
  orders: ReadonlyArray<{ clientId?: C; createdAt: number }>,
): C | undefined {
  if (isStaffEmail(email)) return undefined;
  let latest: { clientId?: C; createdAt: number } | undefined;
  for (const order of orders) {
    if (order.clientId !== undefined && (latest === undefined || order.createdAt > latest.createdAt)) latest = order;
  }
  return latest?.clientId;
}

type SummaryOrder = {
  status: string;
  total: number;
  refundTotal: number;
  createdAt: number;
  billing: { email?: string; phone?: string; address1: string; address2?: string; city: string; state: string; postcode: string; country: string };
};

const cents = (amount: number) => Math.round(amount * 100);

/**
 * Company details from the latest sale order, and sale totals net of refunds.
 * Staff who order for a client type their own billing email, so the email
 * comes from the latest sale billed to anyone else. A client with no sale has
 * neither.
 */
export function clientSummary(orders: ReadonlyArray<SummaryOrder>): { company?: ClientCompany; orderStats?: OrderStats } {
  const sales = orders.filter((order) => countsAsSale(order.status)).sort((a, b) => b.createdAt - a.createdAt);
  if (sales.length === 0) return {};
  const [latest] = sales;
  const { billing } = latest;
  const email = sales.map((order) => order.billing.email).find((candidate) => candidate && !isStaffEmail(candidate));
  const company: ClientCompany = {
    ...(billing.phone ? { phone: billing.phone } : {}),
    ...(email ? { email } : {}),
    ...(billing.address1.trim() !== ""
      ? {
          address: {
            address1: billing.address1,
            ...(billing.address2 ? { address2: billing.address2 } : {}),
            city: billing.city,
            state: billing.state,
            postcode: billing.postcode,
            country: billing.country,
          },
        }
      : {}),
  };
  return {
    company,
    orderStats: {
      orderCount: sales.length,
      totalSpent: sales.reduce((sum, order) => sum + cents(order.total - order.refundTotal), 0) / 100,
      firstOrderAt: Math.min(...sales.map((order) => order.createdAt)),
      lastOrderAt: latest.createdAt,
    },
  };
}

export function profitOf(price: number | null, cost: number | null): { profit: number | null; marginPercent: number | null } {
  if (price === null || cost === null) return { profit: null, marginPercent: null };
  const profit = (cents(price) - cents(cost)) / 100;
  return { profit, marginPercent: price > 0 ? Math.round((profit / price) * 1000) / 10 : null };
}

/** A shopper pays the lower of the negotiated price and the active THS listing's retail, so only a price below it is offered. */
export function shopperPrice(
  terms: ClientPriceTerms,
  listing: { active: boolean; retailPrice: number } | null,
): { unitPrice: number; retailPrice: number } | null {
  if (terms.kind === "retail" || !listing?.active || cents(terms.unitPrice) >= cents(listing.retailPrice)) return null;
  return { unitPrice: terms.unitPrice, retailPrice: listing.retailPrice };
}

export type HistoryLine = {
  skuId?: Id<"skus">;
  orderId: Id<"storefrontOrders">;
  status: string;
  orderedAt: number;
  position: number;
  unitPrice: number;
};

export type HistoryPrice = Extract<ClientPriceTerms, { kind: "order_history" }>;

function later(a: HistoryLine, b: HistoryLine): boolean {
  if (a.orderedAt !== b.orderedAt) return a.orderedAt > b.orderedAt;
  if (a.orderId !== b.orderId) return a.orderId > b.orderId;
  return a.position > b.position;
}

/** Zero-price lines are free goods, not prices. */
export function latestPaidLines(lines: ReadonlyArray<HistoryLine>): Map<Id<"skus">, HistoryLine> {
  const latest = new Map<Id<"skus">, HistoryLine>();
  for (const line of lines) {
    if (line.skuId === undefined || !(line.unitPrice > 0) || !countsAsSale(line.status)) continue;
    const held = latest.get(line.skuId);
    if (held === undefined || later(line, held)) latest.set(line.skuId, line);
  }
  return latest;
}

/** No retail history exists, so a price below today's retail may be a negotiated price or a retail increase since. */
export function historyPrices(
  lines: ReadonlyArray<HistoryLine>,
  retail: ReadonlyMap<Id<"skus">, number>,
): Map<Id<"skus">, HistoryPrice> {
  const prices = new Map<Id<"skus">, HistoryPrice>();
  for (const [skuId, line] of latestPaidLines(lines)) {
    const retailPrice = retail.get(skuId);
    if (retailPrice === undefined || cents(line.unitPrice) >= cents(retailPrice)) continue;
    prices.set(skuId, {
      kind: "order_history",
      unitPrice: cents(line.unitPrice) / 100,
      orderId: line.orderId,
      orderedAt: line.orderedAt,
      retailPrice,
    });
  }
  return prices;
}

type PriceFields = { unitPrice: number; basis: ClientPriceBasis };

export type PricePlan = {
  insert: Array<PriceFields & { skuId: Id<"skus"> }>;
  replace: Array<PriceFields & { _id: Id<"clientPrices"> }>;
  remove: Id<"clientPrices">[];
};

function split({ unitPrice, ...basis }: HistoryPrice): PriceFields {
  return { unitPrice, basis };
}

/** The writes that make a client's order-history prices match `wanted`. A staff price or a retail pin is never touched or shadowed. */
export function planPrices(stored: ReadonlyArray<Doc<"clientPrices">>, wanted: ReadonlyMap<Id<"skus">, HistoryPrice>): PricePlan {
  const plan: PricePlan = { insert: [], replace: [], remove: [] };
  const bySku = new Map(stored.map((row) => [row.skuId, row]));
  for (const row of stored) {
    if (termsOf(row).kind === "order_history" && !wanted.has(row.skuId)) plan.remove.push(row._id);
  }
  for (const [skuId, price] of wanted) {
    const held = bySku.get(skuId);
    if (held === undefined) plan.insert.push({ skuId, ...split(price) });
    else {
      const terms = termsOf(held);
      if (terms.kind === "order_history" && !sameValue(terms, price)) plan.replace.push({ _id: held._id, ...split(price) });
    }
  }
  return plan;
}
