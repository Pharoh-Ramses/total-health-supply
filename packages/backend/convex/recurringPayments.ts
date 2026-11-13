import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { ownedCard, parsePayment, squareRead, squareRequest } from "./lib/recurringSquare";

export const charge = internalAction({
  args: { occurrenceId: v.id("routineOccurrences") },
  handler: async (ctx, args): Promise<null> => {
    const loaded = await ctx.runQuery(internal.recurring.readOccurrence, args);
    if (!loaded || loaded.occurrence.state.kind !== "prepared") return null;
    const occurrence = loaded.occurrence;
    let card;
    try { card = await ownedCard(occurrence.target, occurrence.card.id, loaded.owner); }
    catch {
      await ctx.runMutation(internal.recurring.block, { ...args, reason: "card_verification_failed" }); return null;
    }
    const request = await ctx.runMutation(internal.recurring.beginSend, { ...args, card, target: occurrence.target });
    if (!request) return null;
    let payment;
    try {
      const response = await squareRequest(occurrence.target, "/payments", request);
      const body: unknown = await response.json();
      if (!response.ok && definitiveDecline(response.status, body)) {
        await ctx.runMutation(internal.recurring.decline, args); return null;
      }
      payment = parsePayment(body, occurrence);
    } catch {
      await ctx.runMutation(internal.recurring.unknown, { ...args, reason: "payment_outcome_unknown" }); return null;
    }
    await ctx.runMutation(internal.recurring.outcome, { ...args, payment });
    return null;
  },
});
function definitiveDecline(status: number, body: unknown) {
  if ((status !== 400 && status !== 402) || !body || typeof body !== "object" || !("errors" in body) || !Array.isArray(body.errors) || !body.errors.length) return false;
  const codes = new Set(["CARD_DECLINED", "GENERIC_DECLINE", "CVV_FAILURE", "EXPIRATION_FAILURE", "CARD_EXPIRED", "INSUFFICIENT_FUNDS"]);
  return body.errors.every((error: unknown) => error && typeof error === "object" && "code" in error && typeof error.code === "string" && codes.has(error.code));
}
export const reconcile = internalAction({
  args: { occurrenceId: v.id("routineOccurrences"), paymentId: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const loaded = await ctx.runQuery(internal.recurring.readOccurrence, { occurrenceId: args.occurrenceId });
    if (!loaded || !["sending", "unknown", "payment_pending"].includes(loaded.occurrence.state.kind)) return null;
    let payment;
    try {
      payment = parsePayment(await squareRead(loaded.occurrence.target, `/payments/${encodeURIComponent(args.paymentId)}`), loaded.occurrence);
      if (payment.id !== args.paymentId) throw new Error("payment_id_mismatch");
    } catch {
      await ctx.runMutation(internal.recurring.reconciliationFailed, { occurrenceId: args.occurrenceId }); return null;
    }
    await ctx.runMutation(internal.recurring.outcome, { occurrenceId: args.occurrenceId, payment });
    return null;
  },
});
