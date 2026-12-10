import { v, type Infer } from "convex/values";

import { creditTermsV, INTAKE_CREDIT_LIMIT_MAX_CENTS } from "./intakeWork";

/**
 * Standard test defaults for Net 30 payment terms.
 * Edit this object to change the default due window or credit limit later.
 */
export const NET_30_DEFAULTS = {
  kind: "net_30" as const,
  /** Days from order date until a Net 30 invoice is due. */
  netDays: 30,
  /** Default credit limit in cents when staff enable Net 30 ($5,000.00). */
  defaultLimitCents: 500_000,
  /** Minimum staff-configurable credit limit in cents ($1.00). */
  minLimitCents: 100,
  /** Maximum staff-configurable credit limit in cents ($1,000,000.00). */
  maxLimitCents: INTAKE_CREDIT_LIMIT_MAX_CENTS,
  /** Allowed bounds for staff-configurable net days. */
  minNetDays: 1,
  maxNetDays: 180,
} as const;

export const clientCreditTermsStatusV = v.union(
  v.literal("active"),
  v.literal("paused"),
  v.literal("revoked"),
);
export type ClientCreditTermsStatus = Infer<typeof clientCreditTermsStatusV>;

/** Staff-managed Net 30 standing on a client record. */
export const clientCreditTermsV = v.object({
  status: clientCreditTermsStatusV,
  kind: creditTermsV,
  netDays: v.number(),
  limitCents: v.number(),
  updatedAt: v.number(),
  updatedBy: v.string(),
  note: v.optional(v.string()),
});
export type ClientCreditTerms = Infer<typeof clientCreditTermsV>;

/** Terms snapshot kept on a fulfillment order placed on Net 30. */
export const orderPaymentTermsV = v.object({
  kind: creditTermsV,
  netDays: v.number(),
  /** YYYY-MM-DD in THS business time. Past due starting the next calendar day. */
  dueDay: v.string(),
  dueAt: v.number(),
});
export type OrderPaymentTerms = Infer<typeof orderPaymentTermsV>;

/** Terms snapshot kept on an issued customer invoice. */
export const invoicePaymentTermsV = v.object({
  kind: creditTermsV,
  netDays: v.number(),
  dueDay: v.string(),
});
export type InvoicePaymentTerms = Infer<typeof invoicePaymentTermsV>;

/** Shopper-facing Net 30 standing returned alongside checkoutPlan. */
export const checkoutTermsV = v.object({
  status: v.union(
    v.literal("eligible"),
    v.literal("not_approved"),
    v.literal("paused"),
    v.literal("past_due"),
  ),
  netDays: v.number(),
  limitCents: v.number(),
  usedCents: v.number(),
  availableCents: v.number(),
  pastDueCount: v.number(),
});
export type CheckoutTerms = Infer<typeof checkoutTermsV>;

const DAY_MS = 86_400_000;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Adds whole calendar days to a YYYY-MM-DD string using UTC math to avoid DST drift. */
export function addCalendarDays(day: string, days: number): string {
  const match = ISO_DAY.exec(day);
  if (!match) throw new Error(`Invalid calendar day: ${day}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const shifted = new Date(Date.UTC(year, month - 1, date + days));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function paymentTermsFor(
  orderAt: number,
  placedDay: string,
  netDays: number,
): OrderPaymentTerms {
  return {
    kind: NET_30_DEFAULTS.kind,
    netDays,
    dueDay: addCalendarDays(placedDay, netDays),
    dueAt: orderAt + netDays * DAY_MS,
  };
}

/** Past due starting the day after dueDay. On dueDay itself the invoice is still current. */
export function isPastDue(dueDay: string, today: string): boolean {
  return dueDay < today;
}

export function formatCentsUsd(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

/** Account-level Net 30 summary shown at checkout. Null when the client has no active or paused terms. */
export function checkoutTerms(input: {
  membershipApproved: boolean;
  creditTerms: ClientCreditTerms | null | undefined;
  unpaidCents: number;
  pastDueCount: number;
}): CheckoutTerms | null {
  const { creditTerms } = input;
  if (!creditTerms || creditTerms.status === "revoked") return null;
  const usedCents = Math.max(0, Math.round(input.unpaidCents));
  const availableCents = Math.max(0, creditTerms.limitCents - usedCents);
  const status = !input.membershipApproved
    ? ("not_approved" as const)
    : creditTerms.status === "paused"
      ? ("paused" as const)
      : input.pastDueCount > 0
        ? ("past_due" as const)
        : ("eligible" as const);
  return {
    status,
    netDays: creditTerms.netDays,
    limitCents: creditTerms.limitCents,
    usedCents,
    availableCents,
    pastDueCount: input.pastDueCount,
  };
}

export type TermsOrderDecision =
  | {
      ok: true;
      netDays: number;
      limitCents: number;
      usedCents: number;
      availableCents: number;
    }
  | {
      ok: false;
      code:
        | "no_terms"
        | "not_approved"
        | "terms_paused"
        | "past_due"
        | "over_limit"
        | "invalid_total";
      message: string;
    };

/** Server-side enforcement for placing one order on Net 30 terms. */
export function checkTermsOrder(input: {
  membershipApproved: boolean;
  creditTerms: ClientCreditTerms | null | undefined;
  unpaidCents: number;
  pastDueCount: number;
  orderTotalCents: number;
}): TermsOrderDecision {
  const { creditTerms } = input;
  if (!creditTerms || creditTerms.status === "revoked") {
    return {
      ok: false,
      code: "no_terms",
      message: "Your practice does not have active Net 30 terms.",
    };
  }
  if (!input.membershipApproved) {
    return {
      ok: false,
      code: "not_approved",
      message: "An approved membership is required to order on Net 30 terms.",
    };
  }
  if (creditTerms.status === "paused") {
    return {
      ok: false,
      code: "terms_paused",
      message: "Net 30 terms are currently paused on your account.",
    };
  }
  if (input.pastDueCount > 0) {
    return {
      ok: false,
      code: "past_due",
      message:
        input.pastDueCount === 1
          ? "Net 30 terms are paused while 1 invoice is past due."
          : `Net 30 terms are paused while ${input.pastDueCount} invoices are past due.`,
    };
  }
  if (!Number.isSafeInteger(input.orderTotalCents) || input.orderTotalCents <= 0) {
    return {
      ok: false,
      code: "invalid_total",
      message: "Order total must be greater than zero.",
    };
  }
  const usedCents = Math.max(0, Math.round(input.unpaidCents));
  const availableCents = Math.max(0, creditTerms.limitCents - usedCents);
  if (usedCents + input.orderTotalCents > creditTerms.limitCents) {
    return {
      ok: false,
      code: "over_limit",
      message: `This order (${formatCentsUsd(input.orderTotalCents)}) exceeds your remaining Net 30 credit (${formatCentsUsd(availableCents)} of ${formatCentsUsd(creditTerms.limitCents)}).`,
    };
  }
  return {
    ok: true,
    netDays: creditTerms.netDays,
    limitCents: creditTerms.limitCents,
    usedCents,
    availableCents,
  };
}
