import { convexTest } from "convex-test";
import type { FunctionArgs } from "convex/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { CONSENT_VERSION, nextChargeAt } from "./lib/recurring";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const identity = { subject: "routine-owner", email: "owner@practice.example", emailVerified: true };
const address = { firstName: "Routine", lastName: "Buyer", address1: "1 Main", city: "Austin", state: "TX", postcode: "78701", country: "US" };
const actor = { userId: "staff", orgId: "admin" };
const card = { id: "ccof:owned", customerId: "square-owner", brand: "VISA", last4: "1111" };
const target = { environment: "sandbox", locationId: "location" } as const;
const fetchMock = vi.fn<typeof fetch>();
let postBehavior: "complete" | "decline" | "lost" | "pending" | "malformed";
let providerCard: Record<string, unknown>;
let customerReference: string;
let providerPayment: Record<string, unknown> | null;

beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-12T10:00:00Z"));
  vi.stubEnv("RECURRING_PURCHASES_ENABLED", "true"); vi.stubEnv("SQUARE_ENVIRONMENT", "sandbox");
  vi.stubEnv("SQUARE_LOCATION_ID", "location"); vi.stubEnv("SQUARE_ACCESS_TOKEN", "fake-token");
  vi.stubEnv("SQUARE_RECURRING_WEBHOOK_SIGNATURE_KEY", "fake-webhook-key");
  vi.stubEnv("SQUARE_RECURRING_WEBHOOK_URL", "https://example.convex.site/square/recurring-payments");
  postBehavior = "complete"; customerReference = identity.subject; providerPayment = null;
  providerCard = { id: card.id, customer_id: card.customerId, card_brand: card.brand, last_4: card.last4, enabled: true, exp_month: 12, exp_year: 2030 };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url, init) => {
    const path = String(url);
    if (path.includes("/cards/")) return Response.json({ card: providerCard });
    if (path.includes("/customers/")) return Response.json({ customer: { id: card.customerId, reference_id: customerReference } });
    if (path.includes("/payments/") && init?.method === "GET") return Response.json({ payment: providerPayment });
    if (path.endsWith("/payments") && init?.method === "POST" && typeof init.body === "string") {
      const request: Record<string, unknown> = JSON.parse(init.body);
      providerPayment = { id: "payment-1", status: postBehavior === "pending" ? "PENDING" : "COMPLETED", reference_id: request.reference_id, location_id: request.location_id, customer_id: request.customer_id, amount_money: request.amount_money, receipt_url: "https://squareup.com/receipt/1" };
      if (postBehavior === "lost") throw new Error("response lost");
      if (postBehavior === "decline") return Response.json({ errors: [{ code: "CARD_DECLINED" }] }, { status: 400 });
      if (postBehavior === "malformed") return Response.json({ payment: { id: "mismatch" } });
      return Response.json({ payment: providerPayment });
    }
    throw new Error(`Unexpected fake network route ${path}`);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function setup() {
  vi.setSystemTime(new Date("2026-11-12T10:00:00Z"));
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  const me = t.withIdentity(identity);
  const joined = await me.mutation(api.members.join, { signup: { name: "Routine Practice", licenseNumber: "123", licenseState: "TX", phone: "5125550100", address: { address1: "1 Main", city: "Austin", state: "TX", postcode: "78701" }, referral: { source: "search" } }, savedSkuIds: [] });
  const skus = await t.run(async ctx => {
    await ctx.db.patch(joined.clientId, { membership: { status: "approved", approvedAt: 1, basis: "staff" } });
    const rows = await ctx.db.query("skus").take(3);
    for (const row of rows) await ctx.db.patch(row._id, { weightOz: 1 });
    return rows;
  });
  for (const sku of skus) {
    const stock = await t.withIdentity(STAFF).query(api.inventory.stockForSku, { skuId: sku._id });
    await t.mutation(internal.inventory.setCount, { actor, skuId: sku._id, expectedMovementId: stock!.lastPhysicalMovementId, onHand: 20, reason: "Test stock" });
  }
  const sku = skus[0]; if (!sku) throw new Error("Missing fixture SKU");
  const input = { lines: [{ skuId: sku._id, quantity: 2 }], shipping: address, billing: address };
  const priced = await me.query(api.recurring.quote, input);
  const createInput: FunctionArgs<typeof api.recurring.create> = { ...input, name: "Supplies", cadence: "monthly", firstDate: "2026-11-13", cardId: card.id, quoteFingerprint: priced.fingerprint, maximumCents: priced.totalCents, consentVersion: CONSENT_VERSION, consentAccepted: true };
  return { t, me, sku, skus, clientId: joined.clientId, input, priced, createInput };
}
type Fixture = Awaited<ReturnType<typeof setup>>;
async function create(f: Fixture) { return (await f.me.action(api.recurring.create, f.createInput)).planId; }
async function prepare(f: Fixture, planId: Id<"routinePurchases">) {
  vi.setSystemTime(new Date("2026-11-13T12:00:00Z"));
  const id = await f.t.mutation(internal.recurring.prepare, { planId });
  if (!id) throw new Error("Occurrence not prepared");
  return id;
}
async function occurrence(f: Fixture, id: Id<"routineOccurrences">) {
  const row = await f.t.run(ctx => ctx.db.get(id)); if (!row) throw new Error("Missing occurrence"); return row;
}
async function stock(f: Fixture, skuId = f.sku._id) {
  return await f.t.run(async ctx => {
    const main = await ctx.db.query("locations").withIndex("by_code", q => q.eq("code", "MAIN")).unique();
    if (!main) throw new Error("Missing MAIN");
    return ctx.db.query("inventoryLevels").withIndex("by_sku_location", q => q.eq("skuId", skuId).eq("locationId", main._id)).unique();
  });
}
async function business(f: Fixture) {
  return f.t.run(async ctx => ({ orders: await ctx.db.query("storefrontOrders").collect(), fulfillment: await ctx.db.query("fulfillmentOrders").collect(), lines: await ctx.db.query("storefrontOrderLines").collect(), fulfillmentLines: await ctx.db.query("fulfillmentLines").collect(), stock: await ctx.db.query("inventoryLevels").collect(), movements: await ctx.db.query("inventoryMovements").collect(), customers: await ctx.db.query("storefrontCustomers").collect(), counts: await ctx.db.query("queueCounts").collect() }));
}
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

test("activation requires verified approved identity and exact backend configuration", async () => {
  const f = await setup();
  await expect(f.t.action(api.recurring.create, f.createInput)).rejects.toThrow(/unauthenticated/);
  await expect(f.t.withIdentity({ ...identity, emailVerified: false }).action(api.recurring.create, f.createInput)).rejects.toThrow(/membership/);
  for (const status of ["pending", "declined"] as const) {
    await f.t.run(ctx => ctx.db.patch(f.clientId, { membership: status === "pending" ? { status, requestedAt: 1 } : { status, declinedAt: 1 } }));
    await expect(f.me.action(api.recurring.create, f.createInput)).rejects.toThrow(/membership/);
  }
  await f.t.run(ctx => ctx.db.patch(f.clientId, { membership: { status: "approved", approvedAt: 1, basis: "staff" } }));
  for (const [key, value] of [["RECURRING_PURCHASES_ENABLED", ""], ["RECURRING_PURCHASES_ENABLED", "1"], ["SQUARE_ENVIRONMENT", ""], ["SQUARE_ENVIRONMENT", "production"], ["SQUARE_RECURRING_WEBHOOK_SIGNATURE_KEY", ""]]) {
    vi.stubEnv(key, value);
    expect((await f.me.query(api.recurring.list, {})).availability.enabled).toBe(false);
    await expect(f.me.action(api.recurring.create, f.createInput)).rejects.toThrow(/unavailable/);
    vi.stubEnv(key, key === "RECURRING_PURCHASES_ENABLED" ? "true" : key === "SQUARE_ENVIRONMENT" ? "sandbox" : "fake-webhook-key");
  }
  expect(posts()).toHaveLength(0);
});

test("card ownership, enabled flag and expiry are checked at activation and execution", async () => {
  const f = await setup();
  const initial = { ...providerCard };
  for (const change of [{ enabled: false }, { exp_year: 2025 }, { exp_month: 0 }, { id: "other" }, { customer_id: "other" }]) {
    providerCard = { ...initial, ...change };
    await expect(f.me.action(api.recurring.create, f.createInput)).rejects.toThrow();
  }
  providerCard = initial; customerReference = "foreign";
  await expect(f.me.action(api.recurring.create, f.createInput)).rejects.toThrow(/card/);
  customerReference = identity.subject;
  const id = await create(f); const occ = await prepare(f, id);
  customerReference = "foreign";
  await f.t.action(internal.recurringPayments.charge, { occurrenceId: occ });
  expect(posts()).toHaveLength(0); expect((await stock(f))?.reserved).toBe(0);
  expect((await occurrence(f, occ)).state.kind).toBe("cancelled_before_charge");
  expect((await f.me.query(api.recurring.list, {})).plans[0]?.state).toMatchObject({ kind: "attention" });
});

test("quote normalizes duplicate SKU demand and uses lower-of pricing without stacking", async () => {
  const f = await setup();
  const listing = await f.t.run(ctx => ctx.db.query("storefrontListings").withIndex("by_storefront_sku", q => q.eq("storefrontId", f.sku._id as never).eq("skuId", f.sku._id)).first());
  void listing;
  await f.t.run(async ctx => {
    const rows = await ctx.db.query("storefrontListings").filter(q => q.eq(q.field("skuId"), f.sku._id)).collect();
    for (const row of rows) await ctx.db.patch(row._id, { retailPrice: 10 });
    await ctx.db.insert("clientPrices", { clientId: f.clientId, skuId: f.sku._id, unitPrice: 9.60, basis: { kind: "staff", setAt: 1 } });
  });
  const input = { ...f.input, lines: [{ skuId: f.sku._id, quantity: 1 }, { skuId: f.sku._id, quantity: 2 }] };
  const quote = await f.me.query(api.recurring.quote, input);
  expect(quote.lines).toHaveLength(1); expect(quote.lines[0]).toMatchObject({ quantity: 3, unitPriceCents: 950 });
  f.createInput = { ...f.createInput, ...input, maximumCents: quote.totalCents, quoteFingerprint: quote.fingerprint };
  const planId = await create(f); const occ = await prepare(f, planId);
  expect((await stock(f))?.reserved).toBe(3);
  expect((await business(f)).fulfillmentLines).toHaveLength(1);
  const plan = await f.t.run(ctx => ctx.db.get(planId)); expect(plan?.lines).toEqual([{ skuId: f.sku._id, quantity: 3 }]);
  await f.me.mutation(api.members.unsaveProduct, { skuId: f.sku._id });
  expect((await f.me.query(api.recurring.list, {})).plans[0]?.lines[0]).toMatchObject({ sku: f.sku.sku, title: f.sku.title, quantity: 3 });
  await f.t.action(internal.recurringPayments.charge, { occurrenceId: occ });
  expect(posts()).toHaveLength(1);
  expect(JSON.parse(String(posts()[0]?.[1]?.body)).amount_money.amount).toBe(2850);
  const price = await f.t.run(ctx => ctx.db.query("clientPrices").withIndex("by_client_sku", q => q.eq("clientId", f.clientId).eq("skuId", f.sku._id)).unique());
  if (!price) throw new Error("No price");
  await f.t.run(ctx => ctx.db.patch(price._id, { unitPrice: 8 }));
  expect((await f.me.query(api.recurring.quote, f.input)).lines[0]?.unitPriceCents).toBe(800);
});

test("stale quotes, unaccepted consent, dates, addresses and unsafe quantities cannot activate", async () => {
  const f = await setup();
  await expect(f.me.action(api.recurring.create, { ...f.createInput, quoteFingerprint: "forged" })).rejects.toThrow(/stale_quote/);
  for (const patch of [{ maximumCents: 1 }, { consentAccepted: false }, { consentVersion: "old" }, { firstDate: "2026-02-31" }, { firstDate: "2026-11-11" }, { shipping: { ...address, country: "CA" } }, { lines: [{ skuId: f.sku._id, quantity: 0.5 }] }, { lines: [{ skuId: f.sku._id, quantity: Number.MAX_SAFE_INTEGER }] }]) await expect(f.me.action(api.recurring.create, { ...f.createInput, ...patch })).rejects.toThrow();
  expect((await f.me.query(api.recurring.list, {})).plans).toEqual([]);
  expect(posts()).toHaveLength(0);
});

test("double preparation, claims and completion produce one normal company order and one reservation", async () => {
  const f = await setup(); const planId = await create(f);
  vi.setSystemTime(new Date("2026-11-13T12:00:00Z"));
  await Promise.all([f.t.mutation(internal.recurring.sweep, {}), f.t.mutation(internal.recurring.sweep, {})]);
  const occ = await prepare(f, planId);
  expect(await f.t.mutation(internal.recurring.prepare, { planId })).toBeNull();
  expect((await stock(f))?.reserved).toBe(2);
  await Promise.all([f.t.action(internal.recurringPayments.charge, { occurrenceId: occ }), f.t.action(internal.recurringPayments.charge, { occurrenceId: occ })]);
  expect(posts()).toHaveLength(1);
  const request = JSON.parse(String(posts()[0]?.[1]?.body));
  expect(request.reference_id.length).toBeLessThanOrEqual(40); expect(request.idempotency_key.length).toBeLessThanOrEqual(45);
  expect(request.verification_token).toBeUndefined(); expect(request.customer_details).toBeUndefined();
  expect((await occurrence(f, occ)).state.kind).toBe("paid");
  await f.t.mutation(internal.recurring.commit, { occurrenceId: occ });
  const before = await business(f);
  await f.t.mutation(internal.recurring.commit, { occurrenceId: occ });
  await f.t.mutation(internal.recurring.outcome, { occurrenceId: occ, payment: { id: "payment-1", status: "COMPLETED" } });
  expect(await business(f)).toEqual(before);
  expect(before.orders).toHaveLength(1); expect(before.fulfillment).toHaveLength(1); expect(before.lines).toHaveLength(1);
  expect(before.orders[0]).toMatchObject({ clientId: f.clientId, squarePaymentId: "payment-1", status: "processing", source: "recurring" });
  expect(before.fulfillment[0]).toMatchObject({ paymentStatus: "paid", queue: "ready_to_send", status: "reserved" });
  expect(before.customers.find(c => c.clerkUserId === identity.subject)).toMatchObject({ ordersCount: 1, totalSpent: f.priced.totalCents / 100 });
  expect((await stock(f))?.reserved).toBe(2); expect((await stock(f))?.onHand).toBe(20);
  const jobs = await f.t.run(ctx => ctx.db.query("shipstationJobs").collect()); expect(jobs).toHaveLength(1);
  expect((await f.me.query(api.account.orders, { paginationOpts: { cursor: null, numItems: 10 } })).page).toHaveLength(1);
});

test("a prepared automatic reorder keeps an eligibility record: card, its ship-to state, and its lines' SKU classes", async () => {
  const f = await setup(); const planId = await create(f);
  const occ = await occurrence(f, await prepare(f, planId));
  const order = await f.t.run(ctx => ctx.db.get(occ.storefrontOrderId));
  expect(order?.eligibility).toEqual({
    decidedAt: Date.parse("2026-11-13T12:00:00Z"), method: "card", shipToState: "TX",
    lines: [{ skuId: f.sku._id, sku: f.sku.sku, class: f.sku.distributionClass }],
  });
});

test("stock shortage across products leaves no partial reservation or order and no payment", async () => {
  const f = await setup(); const second = f.skus[1]; if (!second) throw new Error("Missing second SKU");
  const stock = await f.t.withIdentity(STAFF).query(api.inventory.stockForSku, { skuId: second._id });
  await f.t.mutation(internal.inventory.setCount, { actor, skuId: second._id, expectedMovementId: stock!.lastPhysicalMovementId, onHand: 1, reason: "Low stock" });
  const input = { ...f.input, lines: [{ skuId: f.sku._id, quantity: 2 }, { skuId: second._id, quantity: 2 }] };
  const quote = await f.me.query(api.recurring.quote, input);
  f.createInput = { ...f.createInput, ...input, quoteFingerprint: quote.fingerprint, maximumCents: quote.totalCents };
  const planId = await create(f); const before = await business(f);
  vi.setSystemTime(new Date("2026-11-13T12:00:00Z"));
  expect(await f.t.mutation(internal.recurring.prepare, { planId })).toBeNull();
  expect(await business(f)).toEqual(before); expect(posts()).toHaveLength(0);
  expect((await f.me.query(api.recurring.list, {})).plans[0]?.state).toEqual({ kind: "attention", reason: "insufficient_stock" });
});

test.each(["pause", "cancel"] as const)("%s before claim releases once and prevents a charge", async kind => {
  const f = await setup(); const planId = await create(f); const occ = await prepare(f, planId);
  await f.me.mutation(api.recurring[kind], { planId }); const before = await business(f);
  await f.me.mutation(api.recurring[kind], { planId });
  await f.t.action(internal.recurringPayments.charge, { occurrenceId: occ });
  expect(await business(f)).toEqual(before); expect((await stock(f))?.reserved).toBe(0); expect(posts()).toHaveLength(0);
});

test("terminal decline releases once, ambiguous responses retain reservation and cannot resend", async () => {
  for (const behavior of ["decline", "lost", "malformed"] as const) {
    postBehavior = behavior; const f = await setup(); const planId = await create(f); const occ = await prepare(f, planId);
    const count = posts().length;
    await f.t.action(internal.recurringPayments.charge, { occurrenceId: occ });
    expect(posts()).toHaveLength(count + 1);
    expect((await occurrence(f, occ)).state.kind).toBe(behavior === "decline" ? "declined" : "unknown");
    expect((await stock(f))?.reserved).toBe(behavior === "decline" ? 0 : 2);
    const before = await business(f);
    await f.t.action(internal.recurringPayments.charge, { occurrenceId: occ });
    await f.t.mutation(internal.recurring.decline, { occurrenceId: occ });
    expect(await business(f)).toEqual(before); expect(posts()).toHaveLength(count + 1);
    if (behavior !== "decline") await expect(f.me.action(api.recurring.resume, { planId, reviewedQuoteFingerprint: f.priced.fingerprint })).rejects.toThrow(/in_flight/);
  }
});

test("pause after claim blocks future orders but completion settles current order; staff cannot release in flight", async () => {
  const f = await setup(); const planId = await create(f); const occ = await prepare(f, planId);
  const request = await f.t.mutation(internal.recurring.beginSend, { occurrenceId: occ, card, target }); expect(request).toBeTruthy();
  expect(await f.t.mutation(internal.recurring.beginSend, { occurrenceId: occ, card, target })).toBeNull();
  const row = await occurrence(f, occ);
  expect(await f.t.mutation(internal.fulfillment.cancel, { actor, orderId: row.fulfillmentOrderId })).toEqual({ kind: "payment_in_flight" });
  await expect(f.t.mutation(internal.fulfillment.confirmPayment, { actor, orderId: row.fulfillmentOrderId, note: "manual bypass" })).rejects.toThrow(/routine_payment/);
  expect(await f.me.mutation(api.recurring.pause, { planId })).toEqual({ inFlight: true });
  await f.t.mutation(internal.recurring.outcome, { occurrenceId: occ, payment: { id: "payment-1", status: "COMPLETED" } });
  await f.t.mutation(internal.recurring.commit, { occurrenceId: occ });
  expect((await f.me.query(api.recurring.list, {})).plans[0]?.state.kind).toBe("paused");
  vi.setSystemTime(new Date("2027-03-01T12:00:00Z"));
  expect(await f.t.mutation(internal.recurring.prepare, { planId })).toBeNull();
  expect((await business(f)).orders).toHaveLength(1);
});

test("stale sending never grants another POST; signed webhook reconciles lost response and is replay safe", async () => {
  const f = await setup(); const planId = await create(f); const occ = await prepare(f, planId);
  postBehavior = "lost";
  await f.t.action(internal.recurringPayments.charge, { occurrenceId: occ });
  const row = await occurrence(f, occ);
  const body = JSON.stringify({ type: "payment.updated", data: { object: { payment: providerPayment } } });
  const invalid = await f.t.fetch("/square/recurring-payments", { method: "POST", body, headers: { "x-square-hmacsha256-signature": "invalid" } });
  expect(invalid.status).toBe(401); expect((await occurrence(f, occ)).state.kind).toBe("unknown");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("fake-webhook-key"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("https://example.convex.site/square/recurring-payments" + body)))));
  const response = await f.t.fetch("/square/recurring-payments", { method: "POST", body, headers: { "x-square-hmacsha256-signature": signature } });
  expect(response.status).toBe(200);
  await f.t.action(internal.recurringPayments.reconcile, { occurrenceId: occ, paymentId: "payment-1" });
  await f.t.mutation(internal.recurring.commit, { occurrenceId: occ });
  const before = await business(f);
  await f.t.fetch("/square/recurring-payments", { method: "POST", body, headers: { "x-square-hmacsha256-signature": signature } });
  await f.t.action(internal.recurringPayments.reconcile, { occurrenceId: occ, paymentId: "payment-1" });
  expect(await business(f)).toEqual(before); expect(posts()).toHaveLength(1);
  expect((await occurrence(f, occ)).reference).toBe(row.reference);
});

test("known pending IDs poll GET only; wrong payment binding cannot settle", async () => {
  const f = await setup(); const planId = await create(f); const occ = await prepare(f, planId); postBehavior = "pending";
  await f.t.action(internal.recurringPayments.charge, { occurrenceId: occ });
  expect((await occurrence(f, occ)).state.kind).toBe("payment_pending");
  providerPayment = { ...providerPayment, amount_money: { amount: 1, currency: "USD" }, status: "COMPLETED" };
  await f.t.action(internal.recurringPayments.reconcile, { occurrenceId: occ, paymentId: "payment-1" });
  expect((await occurrence(f, occ)).state.kind).toBe("payment_pending");
  expect((await occurrence(f, occ)).lastError).toBe("payment_reconciliation_failed");
  providerPayment = { ...providerPayment, amount_money: { amount: f.priced.totalCents, currency: "USD" } };
  await f.t.action(internal.recurringPayments.reconcile, { occurrenceId: occ, paymentId: "payment-1" });
  await f.t.mutation(internal.recurring.commit, { occurrenceId: occ });
  expect((await occurrence(f, occ)).state.kind).toBe("ordered"); expect(posts()).toHaveLength(1);
});

test("removed member, changed price above maximum and changed merchant cannot execute", async () => {
  for (const change of ["membership", "price", "merchant"] as const) {
    const f = await setup(); const planId = await create(f);
    if (change === "membership") await f.t.run(async ctx => {
      const link = await ctx.db.query("clientUserLinks").withIndex("by_email", q => q.eq("email", identity.email)).first();
      if (!link) throw new Error("No membership link");
      await ctx.db.patch(link._id, { status: { kind: "removed", at: 1, by: "staff" } });
    });
    if (change === "price") await f.t.run(async ctx => {
      const listing = await ctx.db.query("storefrontListings").filter(q => q.eq(q.field("skuId"), f.sku._id)).first();
      if (!listing) throw new Error("No listing"); await ctx.db.patch(listing._id, { retailPrice: listing.retailPrice * 10 });
    });
    if (change === "merchant") vi.stubEnv("SQUARE_LOCATION_ID", "other-location");
    vi.setSystemTime(new Date("2026-11-13T12:00:00Z"));
    expect(await f.t.mutation(internal.recurring.prepare, { planId })).toBeNull();
    expect((await stock(f))?.reserved).toBe(0); expect(posts()).toHaveLength(0);
    expect((await f.me.query(api.recurring.list, {})).plans[0]?.state.kind).toBe("attention");
    vi.stubEnv("SQUARE_LOCATION_ID", "location");
  }
});

test("an automatic reorder never charges a card for an Rx product: the next run blocks and new plans are refused", async () => {
  const f = await setup(); const planId = await create(f);
  await f.t.run(ctx => ctx.db.patch(f.sku._id, { distributionClass: "provider_only" }));
  vi.setSystemTime(new Date("2026-11-13T12:00:00Z"));
  expect(await f.t.mutation(internal.recurring.prepare, { planId })).toBeNull();
  expect((await stock(f))?.reserved).toBe(0); expect(posts()).toHaveLength(0);
  expect((await f.me.query(api.recurring.list, {})).plans[0]?.state).toEqual({ kind: "attention", reason: "rx_requires_invoice" });
  await expect(f.me.query(api.recurring.quote, f.input)).rejects.toThrow(/rx_requires_invoice/);
});

test("owner-only management and resume keep the original ceiling and skip missed periods", async () => {
  const f = await setup(); const planId = await create(f);
  const other = f.t.withIdentity({ subject: "other", email: "other@practice.example", emailVerified: true });
  expect((await other.query(api.recurring.list, {})).plans).toEqual([]);
  for (const fn of [api.recurring.pause, api.recurring.cancel]) await expect(other.mutation(fn, { planId })).rejects.toThrow(/forbidden/);
  await expect(other.action(api.recurring.resume, { planId, reviewedQuoteFingerprint: f.priced.fingerprint })).rejects.toThrow(/forbidden/);
  await f.me.mutation(api.recurring.pause, { planId });
  vi.setSystemTime(new Date("2027-03-17T12:00:00Z"));
  await f.me.action(api.recurring.resume, { planId, reviewedQuoteFingerprint: f.priced.fingerprint });
  const plan = await f.t.run(ctx => ctx.db.get(planId));
  expect(plan?.nextAt).toBe(Date.parse("2027-04-13T12:00:00Z"));
  const publicPlan = (await f.me.query(api.recurring.list, {})).plans[0];
  expect(JSON.stringify(publicPlan)).not.toContain(card.customerId); expect(JSON.stringify(publicPlan)).not.toContain(card.id);
});

test("monthly restores anchor after short months; weekly and biweekly skip every missed slot", () => {
  for (const [year, feb] of [[2026, 28], [2028, 29]]) {
    const first = Date.parse(`${year}-01-31T12:00:00Z`);
    const second = nextChargeAt(first, "monthly", first);
    expect(second).toBe(Date.parse(`${year}-02-${feb}T12:00:00Z`));
    expect(nextChargeAt(first, "monthly", second)).toBe(Date.parse(`${year}-03-31T12:00:00Z`));
  }
  const first = Date.parse("2026-01-01T12:00:00Z");
  expect(nextChargeAt(first, "weekly", first)).toBe(first + 7 * 86400000);
  expect(nextChargeAt(first, "biweekly", first)).toBe(first + 14 * 86400000);
  expect(nextChargeAt(first, "weekly", first + 31 * 86400000)).toBe(first + 35 * 86400000);
});
