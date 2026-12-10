import { v, type Infer } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import { distributionClass, type DistributionClass } from "./domain";
import { licensesOf, licenseV, rxAccess, verifiedReviewV, type RxAccess, type VerifiedLicense } from "./licenses";

/** How an order pays, least strict first. A cart pays by the strictest method among the lines it may order; eligible clients may choose `terms` (Net 30) instead. */
export const paymentMethodV = v.union(v.literal("card"), v.literal("invoice"), v.literal("terms"));
export type PaymentMethod = Infer<typeof paymentMethodV>;
const METHODS: readonly PaymentMethod[] = paymentMethodV.members.map((member) => member.value);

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
  v.object({ kind: v.literal("pay"), method: paymentMethodV, removed: v.array(removedLineV) }),
  v.object({ kind: v.literal("nothing_to_pay"), removed: v.array(removedLineV) }),
);
export type PaymentPlan = Infer<typeof paymentPlanV>;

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

/** Whether ordering a line of this class takes Rx approval for the ship-to state. */
function needsRx(distributionClass: DistributionClass): boolean {
  return distributionClass === "provider_only";
}

/** Why the buyer may not order a line of this class, or null when they may. */
function denial(distributionClass: DistributionClass, rx: RxAccess): RemovedLine["reason"] | null {
  if (METHOD_BY_CLASS[distributionClass] === null) return "not_sold";
  if (needsRx(distributionClass) && rx.kind === "denied") return rx.reason;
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

/** One order line with the SKU class checkout read. `skuId` is absent when no SKU had the line's code, and the class is then unclassified, as the payment plan reads a missing SKU. */
const eligibilityLineV = v.object({ skuId: v.optional(v.id("skus")), sku: v.string(), class: distributionClass });
export type EligibilityLine = Infer<typeof eligibilityLineV>;

/**
 * What let a storefront order through the payment gate, as it stood when the
 * order was placed. It copies the license instead of pointing at it, so a
 * later license edit leaves the order's record as it was.
 */
export const eligibilityRecordV = v.object({
  decidedAt: v.number(),
  method: paymentMethodV,
  shipToState: v.string(),
  lines: v.array(eligibilityLineV),
  /** The verified license behind the Rx approval. Present only when a line needs Rx approval. */
  license: v.optional(
    v.object({
      state: licenseV.fields.state,
      number: licenseV.fields.number,
      practitioner: licenseV.fields.practitioner,
      document: licenseV.fields.document,
      review: verifiedReviewV,
    }),
  ),
});
export type EligibilityRecord = Infer<typeof eligibilityRecordV>;

export function eligibilityLine(sku: Pick<Doc<"skus">, "_id" | "sku" | "distributionClass">) {
  return { skuId: sku._id, sku: sku.sku, class: sku.distributionClass };
}

function recordedLicense({ state, number, practitioner, document, review }: VerifiedLicense): EligibilityRecord["license"] {
  return { state, number, practitioner, document, review };
}

/**
 * The record an order keeps, from the same lines and Rx access the payment
 * plan reads. `method` is how the order pays.
 */
export function eligibilityRecord(
  lines: ReadonlyArray<EligibilityLine>,
  rx: RxAccess,
  order: { method: PaymentMethod; shipToState: string; at: number },
): EligibilityRecord {
  return {
    decidedAt: order.at,
    method: order.method,
    shipToState: order.shipToState,
    lines: [...lines],
    license: rx.kind === "approved" && lines.some((line) => needsRx(line.class)) ? recordedLicense(rx.license) : undefined,
  };
}

export const INVOICE_METHOD_TITLE = "Invoice, bank transfer";
export const TERMS_METHOD_TITLE = "Net 30";

/** The bank transfer instructions invoices print (operator decision D2), or null until the operator sets them. */
export function bankTransferInstructions(): string | null {
  return process.env.BANK_TRANSFER_INSTRUCTIONS?.replace(/\\n/g, "\n").trim() || null;
}
