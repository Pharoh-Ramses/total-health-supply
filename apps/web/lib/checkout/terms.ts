import type { api } from "@ths/backend/api";
import type { FunctionReturnType } from "convex/server";

type CheckoutPlanResult = FunctionReturnType<typeof api.commerce.checkoutPlan>;
export type CheckoutTerms = CheckoutPlanResult["terms"];

export type TermsAvailability =
  | { ok: true; terms: NonNullable<CheckoutTerms> }
  | {
      ok: false;
      reason: "none" | "not_approved" | "paused" | "past_due" | "over_limit";
      terms: NonNullable<CheckoutTerms> | null;
    };

/** Pure client-safe check of whether a checkout view may be placed on Net 30 terms right now. */
export function canPayByTerms(view: {
  method: string | null;
  payable: { subtotalCents: number };
  terms: CheckoutTerms;
}): TermsAvailability {
  if (view.method === null || !view.terms) {
    return { ok: false, reason: "none", terms: null };
  }
  if (view.terms.status !== "eligible") {
    return { ok: false, reason: view.terms.status, terms: view.terms };
  }
  if (
    view.payable.subtotalCents <= 0 ||
    view.payable.subtotalCents > view.terms.availableCents
  ) {
    return { ok: false, reason: "over_limit", terms: view.terms };
  }
  return { ok: true, terms: view.terms };
}
