import { v, type Infer } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { DistributionClass } from "./domain";
import { licensesOf, rxAccess, type RxAccess } from "./licenses";

export type PaymentMethod = "card" | "invoice";

export type CartLine = { skuId: Id<"skus">; class: DistributionClass };

/** A line the buyer may not order. The Rx reasons are `RxDenied["reason"]`. */
export const removedLineV = v.object({
  skuId: v.id("skus"),
  reason: v.union(
    v.literal("not_sold"),
    v.literal("no_license"),
    v.literal("not_approved"),
    v.literal("expired"),
    v.literal("other_state"),
  ),
});
export type RemovedLine = Infer<typeof removedLineV>;

export const paymentPlanV = v.union(
  v.object({ kind: v.literal("pay"), method: v.union(v.literal("card"), v.literal("invoice")), removed: v.array(removedLineV) }),
  v.object({ kind: v.literal("nothing_to_pay"), removed: v.array(removedLineV) }),
);
export type PaymentPlan = Infer<typeof paymentPlanV>;

/** Least strict first. A cart pays by the strictest method among the lines it may order. */
const METHODS: readonly PaymentMethod[] = ["card", "invoice"];

/** The only place a class maps to a payment method. null means the class is never sold. */
const METHOD_BY_CLASS: Record<DistributionClass, PaymentMethod | null> = {
  otc: "card",
  provider_only: "invoice",
  restricted: null,
  unclassified: null,
};

export function methodFor(distributionClass: DistributionClass): PaymentMethod | null {
  return METHOD_BY_CLASS[distributionClass];
}

/** Why the buyer may not order a line of this class, or null when they may. */
function denial(distributionClass: DistributionClass, rx: RxAccess): RemovedLine["reason"] | null {
  if (METHOD_BY_CLASS[distributionClass] === null) return "not_sold";
  if (distributionClass === "provider_only" && rx.kind === "denied") return rx.reason;
  return null;
}

/** The method a cart pays by, and the lines the buyer may not order with the reason for each. `rx` is the buyer's Rx access for the ship-to state. */
export function paymentPlan(lines: ReadonlyArray<CartLine>, rx: RxAccess): PaymentPlan {
  const removed: RemovedLine[] = [];
  let strictest = -1;
  for (const line of lines) {
    const reason = denial(line.class, rx);
    if (reason !== null) removed.push({ skuId: line.skuId, reason });
    else strictest = Math.max(strictest, METHODS.indexOf(METHOD_BY_CLASS[line.class]!));
  }
  return strictest < 0 ? { kind: "nothing_to_pay", removed } : { kind: "pay", method: METHODS[strictest], removed };
}

/** The client's Rx access for a ship-to state. It counts only while the membership is approved. */
export function buyerRx(
  client: Pick<Doc<"clients">, "licenses" | "membership"> | null,
  shipToState: string | null,
  today: string,
): RxAccess {
  if (client === null) return { kind: "denied", reason: "no_license" };
  const access = rxAccess(licensesOf(client), shipToState, today);
  return access.kind === "approved" && client.membership?.status !== "approved" ? { kind: "denied", reason: "not_approved" } : access;
}

export const INVOICE_METHOD_TITLE = "Invoice, bank transfer";

/** The bank transfer instructions invoices print (operator decision D2), or null until the operator sets them. */
export function bankTransferInstructions(): string | null {
  return process.env.BANK_TRANSFER_INSTRUCTIONS?.replace(/\\n/g, "\n").trim() || null;
}
