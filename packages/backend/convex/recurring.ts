import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { shopperClientId, thsAccount } from "./commerce";
import { completeRoutineOrder, prepareRoutineOrder, releaseRoutineOrder } from "./fulfillment";
import { shopperAction, shopperMutation, shopperQuery, type Shopper } from "./lib/access";
import { shopperPrice, termsOf } from "./lib/clients";
import { refuse } from "./lib/command";
import { cardV, cadenceV, configuration, CONSENT_VERSION, firstChargeAt, linesV, nextChargeAt, paymentV, planStateV, PRICING_RULE, quoteV, requireConfiguration, sameTarget, targetV, type Quote } from "./lib/recurring";
import { methodFor } from "./lib/payment";
import { ownedCard, paymentRequest } from "./lib/recurringSquare";
import { storefrontAddress } from "./schema";

const quoteArgs = { lines: linesV, shipping: storefrontAddress, billing: storefrontAddress };
const createArgs = { ...quoteArgs, name: v.string(), cadence: cadenceV, firstDate: v.string(), cardId: v.string(), quoteFingerprint: v.string(), maximumCents: v.number(), consentVersion: v.string(), consentAccepted: v.boolean() };
const resumeArgs = { planId: v.id("routinePurchases"), reviewedQuoteFingerprint: v.string() };
const createdV = v.object({ planId: v.id("routinePurchases") });
type ReadCtx = QueryCtx | MutationCtx;
type QuoteInput = { lines: Infer<typeof linesV>; shipping: Infer<typeof storefrontAddress>; billing: Infer<typeof storefrontAddress> };

async function eligible(ctx: ReadCtx, shopper: Shopper) {
  if (!shopper.verifiedEmail) refuse("membership", "A verified approved company member is required.");
  const found = await thsAccount({ ...ctx, shopper });
  if (!found?.customer || found.storefront.status !== "active") refuse("membership", "Set up your shopper account first.");
  const clientId = await shopperClientId(ctx, shopper, found.customer);
  const client = clientId ? await ctx.db.get(clientId) : null;
  if (!client || client.status !== "active" || client.membership?.status !== "approved") refuse("membership", "An active approved company membership is required.");
  return { ...found, customer: found.customer, client };
}
function validateAddress(address: Infer<typeof storefrontAddress>) {
  for (const key of ["firstName", "lastName", "address1", "city", "state", "postcode", "country"] as const) {
    if (!address[key].trim() || address[key].length > 200) refuse("address", "Complete the billing and shipping address.");
  }
  if (address.country !== "US" || !/^[A-Z]{2}$/.test(address.state) || !/^\d{5}(-\d{4})?$/.test(address.postcode)) refuse("address", "Use a valid US address, state and ZIP code.");
  for (const value of Object.values(address)) if (value.length > 200) refuse("address", "Address fields must be at most 200 characters.");
}
async function buildQuote(ctx: ReadCtx, shopper: Shopper, input: QuoteInput): Promise<Quote> {
  const { storefront, client } = await eligible(ctx, shopper);
  validateAddress(input.shipping); validateAddress(input.billing);
  if (!input.lines.length || input.lines.length > 50) refuse("lines", "Choose between 1 and 50 products.");
  const normalized = new Map<Id<"skus">, number>();
  for (const line of input.lines) {
    const quantity = (normalized.get(line.skuId) ?? 0) + line.quantity;
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0 || !Number.isSafeInteger(quantity)) refuse("quantity", "Use positive whole quantities.");
    normalized.set(line.skuId, quantity);
  }
  const lines: Quote["lines"] = [];
  for (const [skuId, quantity] of [...normalized].sort(([a], [b]) => a.localeCompare(b))) {
    const line = { skuId, quantity };
    const sku = await ctx.db.get(line.skuId);
    const listing = await ctx.db.query("storefrontListings").withIndex("by_storefront_sku", q => q.eq("storefrontId", storefront._id).eq("skuId", line.skuId)).unique();
    if (!sku || sku.status !== "active" || !listing?.active || !sku.weightOz || sku.weightOz <= 0) refuse("product", "A product is unavailable or missing shipping measurements.");
    if (methodFor(sku.distributionClass) !== "card") refuse("rx_requires_invoice", "Prescription products are paid by invoice, so they cannot be on an automatic reorder.");
    const codes = await ctx.db.query("skus").withIndex("by_sku", q => q.eq("sku", sku.sku)).take(2);
    if (codes.length !== 1) refuse("product", "Product SKU is ambiguous.");
    const price = await ctx.db.query("clientPrices").withIndex("by_client_sku", q => q.eq("clientId", client._id).eq("skuId", line.skuId)).unique();
    const company = price ? shopperPrice(termsOf(price), listing) : null;
    const retailCents = Math.round(listing.retailPrice * 100);
    const unitPriceCents = Math.min(Math.round(retailCents * 0.95), company ? Math.round(company.unitPrice * 100) : Infinity);
    const lineTotalCents = unitPriceCents * line.quantity;
    if (!Number.isSafeInteger(unitPriceCents) || unitPriceCents <= 0 || !Number.isSafeInteger(lineTotalCents)) refuse("price", "Product has no valid recurring price.");
    lines.push({ skuId: sku._id, sku: sku.sku, title: sku.title, slug: sku.slug, quantity: line.quantity, unitPriceCents, lineTotalCents });
  }
  const totalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  if (!Number.isSafeInteger(totalCents) || totalCents > 10000000) refuse("price", "Automatic orders must be at most $100,000.");
  const fingerprint = JSON.stringify([CONSENT_VERSION, client._id, lines, input.shipping, input.billing, 0, 0]);
  return { fingerprint, lines, subtotalCents: totalCents, shippingCents: 0, taxCents: 0, totalCents, currency: "USD" };
}
async function ownerPlan(ctx: ReadCtx, shopper: Shopper, id: Id<"routinePurchases">) {
  const plan = await ctx.db.get(id);
  if (!plan || plan.ownerClerkUserId !== shopper.clerkUserId || !shopper.verifiedEmail || plan.ownerVerifiedEmail !== shopper.verifiedEmail) refuse("forbidden", "Automatic purchase not found.");
  return plan;
}
async function currentEligibility(ctx: ReadCtx, plan: Doc<"routinePurchases">) {
  const found = await eligible(ctx, { clerkUserId: plan.ownerClerkUserId, verifiedEmail: plan.ownerVerifiedEmail });
  if (found.client._id !== plan.clientId || found.customer._id !== plan.customerId) refuse("membership", "Company membership changed.");
}
function refusalCode(error: unknown) {
  if (error instanceof ConvexError && error.data && typeof error.data === "object" && "code" in error.data && typeof error.data.code === "string") return error.data.code;
  throw error;
}
export const quote = shopperQuery({ args: quoteArgs, returns: quoteV, handler: (ctx, args) => buildQuote(ctx, ctx.shopper, args) });
export const list = shopperQuery({
  args: {},
  returns: v.object({ availability: v.object({ enabled: v.boolean(), reason: v.union(v.string(), v.null()) }), consentVersion: v.string(), pricingRule: v.string(), plans: v.array(v.object({
    id: v.id("routinePurchases"), name: v.string(), revision: v.number(), lines: v.array(v.object({ skuId: v.id("skus"), quantity: v.number(), sku: v.string(), title: v.string() })), cadence: cadenceV, firstDate: v.string(), nextAt: v.number(), shipping: storefrontAddress, billing: storefrontAddress, maximumCents: v.number(), card: v.object({ brand: v.string(), last4: v.string() }), state: planStateV,
    currentOccurrence: v.union(v.null(), v.object({ id: v.id("routineOccurrences"), dueAt: v.number(), state: v.string(), error: v.union(v.string(), v.null()), totalCents: v.number(), orderId: v.union(v.id("storefrontOrders"), v.null()) })),
  })) }),
  handler: async ctx => {
    const enabled = configuration() !== null;
    const plans = await ctx.db.query("routinePurchases").withIndex("by_owner", q => q.eq("ownerClerkUserId", ctx.shopper.clerkUserId)).order("desc").take(100);
    return { availability: { enabled, reason: enabled ? null : "Automatic purchasing is not enabled and configured." }, consentVersion: CONSENT_VERSION, pricingRule: PRICING_RULE, plans: await Promise.all(plans.map(async p => {
      const occurrence = p.currentOccurrenceId ? await ctx.db.get(p.currentOccurrenceId) : null;
      return { id: p._id, name: p.name, revision: p.revision, lines: p.acceptedQuote.lines.map(({ skuId, quantity, sku, title }) => ({ skuId, quantity, sku, title })), cadence: p.cadence, firstDate: p.firstDate, nextAt: p.nextAt, shipping: p.shipping, billing: p.billing, maximumCents: p.maximumCents, card: { brand: p.card.brand, last4: p.card.last4 }, state: p.state,
        currentOccurrence: occurrence ? { id: occurrence._id, dueAt: occurrence.dueAt, state: occurrence.state.kind, error: occurrence.lastError ?? null, totalCents: occurrence.quote.totalCents, orderId: occurrence.state.kind === "ordered" ? occurrence.storefrontOrderId : null } : null };
    })) };
  },
});
export const create = shopperAction({ args: createArgs, returns: createdV, handler: async (ctx, args): Promise<{ planId: Id<"routinePurchases"> }> => {
  const config = requireConfiguration();
  await ctx.runQuery(internal.recurring.activationCheck, { input: args });
  const card = await ownedCard(config.target, args.cardId, ctx.shopper.clerkUserId);
  return await ctx.runMutation(internal.recurring.activate, { input: args, card, target: config.target });
} });
export const activationCheck = internalQuery({ args: { input: v.object(createArgs) }, handler: async (ctx, { input }) => {
  const shopper = await actionShopper(ctx);
  await buildQuote(ctx, shopper, input);
  return null;
} });
async function actionShopper(ctx: ReadCtx): Promise<Shopper> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) refuse("unauthenticated", "Sign in first.");
  return { clerkUserId: identity.subject, verifiedEmail: identity.emailVerified === true ? identity.email?.trim().toLowerCase() || null : null };
}
export const activate = internalMutation({ args: { input: v.object(createArgs), card: cardV, target: targetV }, returns: createdV, handler: async (ctx, { input, card, target }) => {
  const shopper = await actionShopper(ctx);
  const config = requireConfiguration();
  if (!sameTarget(config.target, target) || card.id !== input.cardId) refuse("configuration", "Payment configuration changed.");
  const found = await eligible(ctx, shopper);
  const priced = await buildQuote(ctx, shopper, input);
  if (priced.fingerprint !== input.quoteFingerprint) refuse("stale_quote", "Prices changed. Review a fresh quote.");
  if (!Number.isSafeInteger(input.maximumCents) || input.maximumCents < priced.totalCents || input.maximumCents > 10000000) refuse("maximum", "Review a valid maximum charge.");
  if (!input.consentAccepted || input.consentVersion !== CONSENT_VERSION) refuse("consent", "Accept the current recurring charge terms.");
  if (!input.name.trim() || input.name.length > 100) refuse("name", "Name must be between 1 and 100 characters.");
  const firstAt = firstChargeAt(input.firstDate, Date.now());
  const active = await ctx.db.query("routinePurchases").withIndex("by_owner", q => q.eq("ownerClerkUserId", shopper.clerkUserId)).take(100);
  if (active.length >= 100) refuse("limit", "Automatic purchase limit reached.");
  const planId = await ctx.db.insert("routinePurchases", { ownerClerkUserId: shopper.clerkUserId, ownerVerifiedEmail: found.customer.clerkUserId && shopper.verifiedEmail ? shopper.verifiedEmail : refuse("membership", "Verified owner required."), customerId: found.customer._id, clientId: found.client._id,
    name: input.name.trim(), revision: 1, acceptedQuote: priced, lines: priced.lines.map(({ skuId, quantity }) => ({ skuId, quantity })), cadence: input.cadence, firstDate: input.firstDate, firstAt, nextAt: firstAt,
    shipping: input.shipping, billing: input.billing, card, target, maximumCents: input.maximumCents, consentVersion: CONSENT_VERSION, consentAt: Date.now(), state: { kind: "active" }, createdAt: Date.now(),
  });
  return { planId };
} });

async function stop(ctx: MutationCtx, shopper: Shopper, id: Id<"routinePurchases">, kind: "paused" | "cancelled") {
  const plan = await ownerPlan(ctx, shopper, id);
  await currentEligibility(ctx, plan);
  const current = plan.currentOccurrenceId ? await ctx.db.get(plan.currentOccurrenceId) : null;
  const inFlight = !!current && ["sending", "unknown", "payment_pending", "paid"].includes(current.state.kind);
  if (current?.state.kind === "prepared") {
    await releaseRoutineOrder(ctx, current);
    await ctx.db.patch(current._id, { state: { kind: "cancelled_before_charge" }, updatedAt: Date.now() });
  }
  await ctx.db.patch(plan._id, { state: { kind }, revision: plan.revision + 1 });
  return { inFlight };
}
export const pause = shopperMutation({ args: { planId: v.id("routinePurchases") }, returns: v.object({ inFlight: v.boolean() }), handler: (ctx, args) => stop(ctx, ctx.shopper, args.planId, "paused") });
export const cancel = shopperMutation({ args: { planId: v.id("routinePurchases") }, returns: v.object({ inFlight: v.boolean() }), handler: (ctx, args) => stop(ctx, ctx.shopper, args.planId, "cancelled") });
export const resumeCheck = internalQuery({ args: resumeArgs, handler: async (ctx, args) => {
  const plan = await ownerPlan(ctx, await actionShopper(ctx), args.planId);
  await currentEligibility(ctx, plan);
  return plan;
} });
export const resume = shopperAction({ args: resumeArgs, returns: createdV, handler: async (ctx, args): Promise<{ planId: Id<"routinePurchases"> }> => {
  const config = requireConfiguration();
  const plan = await ctx.runQuery(internal.recurring.resumeCheck, args);
  const card = await ownedCard(config.target, plan.card.id, ctx.shopper.clerkUserId);
  return await ctx.runMutation(internal.recurring.reactivate, { ...args, card, target: config.target });
} });
export const reactivate = internalMutation({ args: { ...resumeArgs, card: cardV, target: targetV }, returns: createdV, handler: async (ctx, args) => {
  const plan = await ownerPlan(ctx, await actionShopper(ctx), args.planId);
  await currentEligibility(ctx, plan);
  const config = requireConfiguration();
  if (!sameTarget(config.target, plan.target) || !sameTarget(args.target, plan.target) || args.card.id !== plan.card.id || args.card.customerId !== plan.card.customerId) refuse("configuration", "Saved payment binding changed. Create a new plan.");
  if (plan.state.kind === "cancelled") refuse("cancelled", "Create a new plan after cancellation.");
  const current = plan.currentOccurrenceId ? await ctx.db.get(plan.currentOccurrenceId) : null;
  if (current && ["prepared", "sending", "unknown", "payment_pending", "paid"].includes(current.state.kind)) refuse("in_flight", "Current payment must be resolved first.");
  const priced = await buildQuote(ctx, await actionShopper(ctx), plan);
  if (priced.fingerprint !== args.reviewedQuoteFingerprint) refuse("stale_quote", "Review a fresh quote.");
  if (priced.totalCents > plan.maximumCents) refuse("maximum", "Create a new plan to accept a higher maximum.");
  await ctx.db.patch(plan._id, { state: { kind: "active" }, revision: plan.revision + 1, nextAt: nextChargeAt(plan.firstAt, plan.cadence, Date.now()) });
  return { planId: plan._id };
} });

export const prepare = internalMutation({ args: { planId: v.id("routinePurchases") }, handler: async (ctx, { planId }) => {
  const plan = await ctx.db.get(planId);
  if (!plan || plan.state.kind !== "active" || plan.nextAt > Date.now()) return null;
  const previous = plan.currentOccurrenceId ? await ctx.db.get(plan.currentOccurrenceId) : null;
  if (previous && ["prepared", "sending", "unknown", "payment_pending", "paid"].includes(previous.state.kind)) return null;
  const duplicate = await ctx.db.query("routineOccurrences").withIndex("by_plan_due", q => q.eq("planId", planId).eq("dueAt", plan.nextAt)).unique();
  if (duplicate) return null;
  const config = configuration();
  if (!config || !sameTarget(config.target, plan.target)) {
    await ctx.db.patch(planId, { state: { kind: "attention", reason: "configuration" } }); return null;
  }
  let priced: Quote;
  try {
    await currentEligibility(ctx, plan);
    priced = await buildQuote(ctx, { clerkUserId: plan.ownerClerkUserId, verifiedEmail: plan.ownerVerifiedEmail }, plan);
  } catch (error) {
    await ctx.db.patch(planId, { state: { kind: "attention", reason: refusalCode(error) } }); return null;
  }
  if (priced.totalCents > plan.maximumCents) { await ctx.db.patch(planId, { state: { kind: "attention", reason: "price_above_maximum" } }); return null; }
  const reference = `rp-${crypto.randomUUID()}`;
  const prepared = await prepareRoutineOrder(ctx, { plan, quote: priced, reference });
  if (prepared.kind === "blocked") { await ctx.db.patch(planId, { state: { kind: "attention", reason: prepared.reason } }); return null; }
  const occurrenceId = await ctx.db.insert("routineOccurrences", { planId, revision: plan.revision, dueAt: plan.nextAt, quote: priced, target: plan.target, card: plan.card, request: paymentRequest({ reference, plan, totalCents: priced.totalCents }), reference, storefrontOrderId: prepared.storefrontOrderId, fulfillmentOrderId: prepared.fulfillmentOrderId, state: { kind: "prepared" }, updatedAt: Date.now() });
  await ctx.db.patch(planId, { currentOccurrenceId: occurrenceId });
  await ctx.scheduler.runAfter(0, internal.recurringPayments.charge, { occurrenceId });
  return occurrenceId;
} });
export const readOccurrence = internalQuery({ args: { occurrenceId: v.id("routineOccurrences") }, handler: async (ctx, args) => {
  const occurrence = await ctx.db.get(args.occurrenceId);
  if (!occurrence) return null;
  const plan = await ctx.db.get(occurrence.planId);
  return plan ? { occurrence, owner: plan.ownerClerkUserId } : null;
} });
export const beginSend = internalMutation({ args: { occurrenceId: v.id("routineOccurrences"), card: cardV, target: targetV }, handler: async (ctx, args) => {
  const occurrence = await ctx.db.get(args.occurrenceId);
  if (!occurrence || occurrence.state.kind !== "prepared") return null;
  const plan = await ctx.db.get(occurrence.planId);
  const config = configuration();
  let reason: string | null = null;
  if (!plan || plan.state.kind !== "active" || plan.revision !== occurrence.revision) reason = "plan_changed";
  else if (!config || !sameTarget(config.target, occurrence.target) || !sameTarget(args.target, occurrence.target)) reason = "configuration";
  else if (args.card.id !== occurrence.card.id || args.card.customerId !== occurrence.card.customerId) reason = "card";
  else {
    try {
      await currentEligibility(ctx, plan);
      const priced = await buildQuote(ctx, { clerkUserId: plan.ownerClerkUserId, verifiedEmail: plan.ownerVerifiedEmail }, plan);
      if (priced.fingerprint !== occurrence.quote.fingerprint) reason = "price_or_product_changed";
    } catch (error) { reason = refusalCode(error); }
    const order = await ctx.db.get(occurrence.fulfillmentOrderId);
    if (!order || order.status === "cancelled" || order.paymentStatus === "paid") reason = "order_changed";
  }
  if (reason) { await blockPrepared(ctx, occurrence, reason); return null; }
  await ctx.db.patch(occurrence._id, { state: { kind: "sending", at: Date.now() }, updatedAt: Date.now() });
  if (plan) await ctx.db.patch(plan._id, { state: { kind: "attention", reason: "payment_processing" } });
  return occurrence.request;
} });
async function blockPrepared(ctx: MutationCtx, occurrence: Doc<"routineOccurrences">, reason: string) {
  if (occurrence.state.kind !== "prepared") return;
  await releaseRoutineOrder(ctx, occurrence);
  await ctx.db.patch(occurrence._id, { state: { kind: "cancelled_before_charge" }, updatedAt: Date.now() });
  const plan = await ctx.db.get(occurrence.planId);
  if (plan?.state.kind === "active") await ctx.db.patch(plan._id, { state: { kind: "attention", reason } });
}
export const block = internalMutation({ args: { occurrenceId: v.id("routineOccurrences"), reason: v.string() }, handler: async (ctx, args) => {
  const occurrence = await ctx.db.get(args.occurrenceId);
  if (occurrence) await blockPrepared(ctx, occurrence, args.reason);
} });
export const unknown = internalMutation({ args: { occurrenceId: v.id("routineOccurrences"), reason: v.string() }, handler: async (ctx, args) => {
  const occurrence = await ctx.db.get(args.occurrenceId);
  if (!occurrence || occurrence.state.kind !== "sending") return;
  await ctx.db.patch(occurrence._id, { state: { kind: "unknown", reason: args.reason }, updatedAt: Date.now() });
  const plan = await ctx.db.get(occurrence.planId);
  if (plan?.state.kind === "active" || (plan?.state.kind === "attention" && plan.state.reason === "payment_processing")) await ctx.db.patch(plan._id, { state: { kind: "attention", reason: "payment_unknown" } });
} });
export const outcome = internalMutation({ args: { occurrenceId: v.id("routineOccurrences"), payment: paymentV }, handler: async (ctx, args) => {
  const occurrence = await ctx.db.get(args.occurrenceId);
  if (!occurrence || !["sending", "unknown", "payment_pending"].includes(occurrence.state.kind)) return;
  if (occurrence.state.kind === "payment_pending" && occurrence.state.paymentId !== args.payment.id) refuse("payment", "Payment ID mismatch.");
  const payment = args.payment;
  if (payment.status === "COMPLETED") {
    await ctx.db.patch(occurrence._id, { state: { kind: "paid", paymentId: payment.id, ...(payment.receiptUrl ? { receiptUrl: payment.receiptUrl } : {}) }, updatedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.recurring.commit, { occurrenceId: occurrence._id });
    return;
  }
  if (payment.status === "FAILED" || payment.status === "CANCELED") {
    await releaseRoutineOrder(ctx, occurrence);
    await ctx.db.patch(occurrence._id, { state: { kind: "declined", reason: payment.status }, updatedAt: Date.now() });
    const plan = await ctx.db.get(occurrence.planId);
    if (plan?.state.kind === "active" || plan?.state.kind === "attention") await ctx.db.patch(plan._id, { state: { kind: "attention", reason: "payment_declined" } });
  } else {
    await ctx.db.patch(occurrence._id, { state: { kind: "payment_pending", paymentId: payment.id }, updatedAt: Date.now() });
  }
} });
export const commit = internalMutation({ args: { occurrenceId: v.id("routineOccurrences") }, handler: async (ctx, args) => {
  const occurrence = await ctx.db.get(args.occurrenceId);
  if (!occurrence || occurrence.state.kind !== "paid") return;
  await completeRoutineOrder(ctx, occurrence, { id: occurrence.state.paymentId, receiptUrl: occurrence.state.receiptUrl });
  await ctx.db.patch(occurrence._id, { state: { kind: "ordered", paymentId: occurrence.state.paymentId }, updatedAt: Date.now() });
  const plan = await ctx.db.get(occurrence.planId);
  if (plan) await ctx.db.patch(plan._id, { nextAt: nextChargeAt(plan.firstAt, plan.cadence, Date.now()), ...(plan.state.kind === "attention" && plan.state.reason === "payment_processing" ? { state: { kind: "active" as const } } : {}) });
} });
export const webhook = internalMutation({ args: { reference: v.string(), paymentId: v.string() }, handler: async (ctx, args) => {
  const occurrence = await ctx.db.query("routineOccurrences").withIndex("by_reference", q => q.eq("reference", args.reference)).unique();
  if (occurrence && ["sending", "unknown", "payment_pending"].includes(occurrence.state.kind)) await ctx.scheduler.runAfter(0, internal.recurringPayments.reconcile, { occurrenceId: occurrence._id, paymentId: args.paymentId });
} });
export const sweep = internalMutation({ args: {}, handler: async ctx => {
  const due = await ctx.db.query("routinePurchases").withIndex("by_due", q => q.eq("state.kind", "active").lte("nextAt", Date.now())).take(50);
  for (const plan of due) await ctx.scheduler.runAfter(0, internal.recurring.prepare, { planId: plan._id });
  for (const kind of ["prepared", "sending", "payment_pending", "paid"] as const) {
    const rows = await ctx.db.query("routineOccurrences").withIndex("by_state_updated", q => q.eq("state.kind", kind).lte("updatedAt", Date.now() - 300000)).take(50);
    for (const row of rows) {
      if (row.state.kind === "prepared") await ctx.scheduler.runAfter(0, internal.recurringPayments.charge, { occurrenceId: row._id });
      if (row.state.kind === "sending") await ctx.scheduler.runAfter(0, internal.recurring.unknown, { occurrenceId: row._id, reason: "send_outcome_missing" });
      if (row.state.kind === "payment_pending") await ctx.scheduler.runAfter(0, internal.recurringPayments.reconcile, { occurrenceId: row._id, paymentId: row.state.paymentId });
      if (row.state.kind === "paid") await ctx.scheduler.runAfter(0, internal.recurring.commit, { occurrenceId: row._id });
      await ctx.db.patch(row._id, { updatedAt: Date.now() });
    }
  }
} });

export const decline = internalMutation({ args: { occurrenceId: v.id("routineOccurrences") }, handler: async (ctx, args) => {
  const occurrence = await ctx.db.get(args.occurrenceId);
  if (!occurrence || occurrence.state.kind !== "sending") return;
  await releaseRoutineOrder(ctx, occurrence);
  await ctx.db.patch(occurrence._id, { state: { kind: "declined", reason: "card_declined" }, updatedAt: Date.now() });
  const plan = await ctx.db.get(occurrence.planId);
  if (plan?.state.kind === "active" || plan?.state.kind === "attention") await ctx.db.patch(plan._id, { state: { kind: "attention", reason: "payment_declined" } });
} });
export const reconciliationFailed = internalMutation({ args: { occurrenceId: v.id("routineOccurrences") }, handler: async (ctx, args) => {
  const occurrence = await ctx.db.get(args.occurrenceId);
  if (!occurrence || !["sending", "unknown", "payment_pending"].includes(occurrence.state.kind)) return;
  await ctx.db.patch(occurrence._id, { lastError: "payment_reconciliation_failed", updatedAt: Date.now() });
} });
