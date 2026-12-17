import { createInterface } from "node:readline";

const storefront = process.argv[2];
if (!storefront || process.stdin.isTTY) {
  throw new Error("Pass a storefront ID and pipe the storefrontCustomers JSONL export to stdin.");
}
const groups = new Map();
let rows = 0;
let missingEmail = 0;
let nonCanonicalEmail = 0;
let line = 0;
for await (const text of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  line++;
  if (!text.trim()) continue;
  let row;
  try {
    row = JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON on line " + line);
  }
  if (typeof row?.storefrontId !== "string" || typeof row.email !== "string" || !Number.isInteger(row.ordersCount)) {
    throw new Error("Expected a storefrontCustomers export on line " + line);
  }
  if (row.storefrontId !== storefront) continue;
  rows++;
  const email = row.email.trim().toLowerCase();
  if (!email) {
    missingEmail++;
    continue;
  }
  if (row.email !== email) nonCanonicalEmail++;
  let group = groups.get(email);
  if (!group) {
    group = { count: 0, woo: new Set(), clients: new Set(), accounts: new Set() };
    groups.set(email, group);
  }
  group.count++;
  if (row.wooCommerceId != null) group.woo.add(row.wooCommerceId);
  if (row.clientId) group.clients.add(row.clientId);
  if (row.clerkUserId) group.accounts.add(row.clerkUserId);
}
if (!rows) throw new Error("No rows for this storefront. Confirm the export and storefront ID.");
const counts = { rows, missingEmail, nonCanonicalEmail, duplicateEmails: 0, multipleWooIds: 0, multiplePractices: 0, multipleLogins: 0 };
for (const group of groups.values()) {
  if (group.count > 1) counts.duplicateEmails++;
  if (group.woo.size > 1) counts.multipleWooIds++;
  if (group.clients.size > 1) counts.multiplePractices++;
  if (group.accounts.size > 1) counts.multipleLogins++;
}
console.log(JSON.stringify(counts, null, 2));
