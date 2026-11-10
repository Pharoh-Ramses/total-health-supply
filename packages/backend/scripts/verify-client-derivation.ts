/**
 * Runs the client rules from `convex/lib/clients.ts` over a Convex snapshot
 * export, in the order the backfill runs them, and prints what they derive.
 *
 *   tsx scripts/verify-client-derivation.ts <snapshot dir>
 *
 * The directory holds one `<table>/documents.jsonl` per table, as
 * `npx convex export` writes them, unzipped.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import type { Doc, Id } from "../convex/_generated/dataModel";
import {
  chooseClient,
  clientOfCustomer,
  clientSummary,
  historyPrices,
  isStaffEmail,
  latestPaidLines,
  type CompanyKey,
  type HistoryLine,
} from "../convex/lib/clients";
import { countsAsSale } from "../convex/lib/orderStatus";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: tsx scripts/verify-client-derivation.ts <snapshot dir>");
  process.exit(1);
}

function table<T>(name: string): T[] {
  const text = readFileSync(path.join(dir, name, "documents.jsonl"), "utf8");
  return text.split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line) as T);
}

type ClientId = Id<"clients">;
const orders = table<Doc<"storefrontOrders">>("storefrontOrders")
  .filter((order) => order.source === "woocommerce")
  .sort((a, b) => a.createdAt - b.createdAt);
const lines = table<Doc<"storefrontOrderLines">>("storefrontOrderLines");
const customers = table<Doc<"storefrontCustomers">>("storefrontCustomers");
const skus = new Map(table<Doc<"skus">>("skus").map((sku) => [sku._id, sku]));
const ths = table<Doc<"storefronts">>("storefronts").find((storefront) => storefront.slug === "ths");
const listings = new Map(
  table<Doc<"storefrontListings">>("storefrontListings")
    .filter((listing) => listing.storefrontId === ths?._id)
    .map((listing) => [listing.skuId, listing.retailPrice]),
);

const byKey = new Map<CompanyKey, ClientId>();
const names = new Map<ClientId, Set<string>>();
const clientOf = new Map<Id<"storefrontOrders">, ClientId>();
for (const phase of ["sales", "orders"] as const) {
  for (const order of orders) {
    if (phase === "sales" && !countsAsSale(order.status)) continue;
    const choice = chooseClient({ status: order.status, company: order.billing.company }, (key) => byKey.get(key));
    if (choice.kind === "none") continue;
    const clientId = choice.kind === "create" ? (`client:${choice.key}` as ClientId) : choice.clientId;
    if (choice.kind === "create") byKey.set(choice.key, clientId);
    names.set(clientId, (names.get(clientId) ?? new Set()).add(choice.name));
    clientOf.set(order._id, clientId);
  }
}

const ordersOf = new Map<Id<"storefrontCustomers">, Array<{ clientId?: ClientId; createdAt: number }>>();
for (const order of orders) {
  const held = ordersOf.get(order.customerId) ?? [];
  held.push({ clientId: clientOf.get(order._id), createdAt: order.createdAt });
  ordersOf.set(order.customerId, held);
}
const users = new Map<ClientId, number>();
const staff = new Map<string, Set<ClientId>>();
for (const customer of customers) {
  const own = ordersOf.get(customer._id) ?? [];
  const clientId = clientOfCustomer(customer.email, own);
  if (clientId !== undefined) users.set(clientId, (users.get(clientId) ?? 0) + 1);
  if (isStaffEmail(customer.email)) {
    const served = new Set(own.flatMap((order) => (order.clientId ? [order.clientId] : [])));
    if (served.size > 0) staff.set(customer.email, served);
  }
}

const linesOf = new Map<ClientId, HistoryLine[]>();
for (const line of lines) {
  const clientId = clientOf.get(line.orderId);
  if (clientId === undefined) continue;
  const held = linesOf.get(clientId) ?? [];
  held.push(line);
  linesOf.set(clientId, held);
}
const ordersByClient = new Map<ClientId, Doc<"storefrontOrders">[]>();
for (const order of orders) {
  const clientId = clientOf.get(order._id);
  if (clientId === undefined) continue;
  ordersByClient.set(clientId, [...(ordersByClient.get(clientId) ?? []), order]);
}

const pairs = { paid: 0, belowRetail: 0, atOrAboveRetail: 0, noRetail: 0, fromListing: 0, fromWoo: 0 };
let zeroPriceLines = 0;
let withoutStats = 0;
for (const clientId of names.keys()) {
  const clientLines = linesOf.get(clientId) ?? [];
  zeroPriceLines += clientLines.filter((line) => line.unitPrice === 0 && countsAsSale(line.status)).length;
  const retail = new Map<Id<"skus">, number>();
  for (const skuId of latestPaidLines(clientLines).keys()) {
    pairs.paid += 1;
    const listed = listings.get(skuId);
    const price = listed ?? skus.get(skuId)?.wooRetailPrice;
    if (price === undefined) {
      pairs.noRetail += 1;
      continue;
    }
    if (listed !== undefined) pairs.fromListing += 1;
    else pairs.fromWoo += 1;
    retail.set(skuId, price);
  }
  const negotiated = historyPrices(clientLines, retail).size;
  pairs.belowRetail += negotiated;
  pairs.atOrAboveRetail += retail.size - negotiated;
  const summary = clientSummary(
    (ordersByClient.get(clientId) ?? []).map((order) => ({ ...order, refundTotal: order.woo?.refundTotal ?? 0 })),
  );
  if (summary.orderStats === undefined) withoutStats += 1;
}

const withCompany = orders.filter((order) => (order.billing.company ?? "").trim() !== "").length;
const multiName = [...names.values()].filter((set) => set.size > 1).length;
const userTotal = [...users.values()].reduce((sum, count) => sum + count, 0);

console.log(`Woo orders: ${orders.length} (${withCompany} name a company)`);
console.log(`Clients created: ${names.size} (${multiName} under more than one company string, ${withoutStats} with no sale)`);
console.log(`Client users: ${userTotal} across ${users.size} clients`);
console.log(`Orders with a client: ${clientOf.size} (${withCompany - clientOf.size} name a company and have none)`);
console.log(
  `Negotiated prices: ${pairs.belowRetail} of ${pairs.paid} client and SKU pairs with a paid line ` +
    `(${pairs.atOrAboveRetail} at or above retail, ${pairs.noRetail} with no retail; ` +
    `retail from the THS listing ${pairs.fromListing}, from Woo ${pairs.fromWoo}; ${zeroPriceLines} zero-price sale lines skipped)`,
);
const billed = new Map<string, { orders: number; clients: Set<ClientId> }>();
for (const order of orders) {
  const clientId = clientOf.get(order._id);
  if (clientId === undefined || !isStaffEmail(order.email)) continue;
  const held = billed.get(order.email) ?? { orders: 0, clients: new Set() };
  held.orders += 1;
  billed.set(order.email, { ...held, clients: held.clients.add(clientId) });
}
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
console.log(`Staff-email exclusions: ${plural(staff.size, "staff login")} kept out of client users, ${plural(billed.size, "staff billing email")} kept out of contacts`);
for (const [email, served] of [...staff].sort((a, b) => b[1].size - a[1].size)) {
  console.log(`  login ${email} ordered for ${plural(served.size, "client")} and is a user of none`);
}
for (const [email, { orders: count, clients }] of [...billed].sort((a, b) => b[1].orders - a[1].orders)) {
  console.log(`  billing ${email} on ${plural(count, "order")} for ${plural(clients.size, "client")}`);
}
