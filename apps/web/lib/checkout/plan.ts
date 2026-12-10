import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import type { FunctionReturnType } from "convex/server";

import {
  getCheckoutSummary,
  summarize,
  type CheckoutLineItem,
  type CheckoutSummary,
} from "@/lib/cart/checkout";
import type { Cart } from "@/lib/cart/types";
import {
  canPayByTerms,
  type CheckoutTerms,
  type TermsAvailability,
} from "@/lib/checkout/terms";
import { getShopperConvexClient } from "@/lib/convex/client";

export { canPayByTerms, type CheckoutTerms, type TermsAvailability };

type CheckoutPlanResult = FunctionReturnType<typeof api.commerce.checkoutPlan>;
export type PaymentPlan = CheckoutPlanResult["plan"];
export type RemovedReason = PaymentPlan["removed"][number]["reason"];

/** A cart line, and why the buyer may not order it when the plan removed it. */
export type PlannedLine = CheckoutLineItem & { removed: RemovedReason | null };

/**
 * What checkout shows and charges for one ship-to state. `payable` sums only
 * the lines the buyer may order, so card, invoice, and Net 30 paths all use it.
 */
export type CheckoutView = {
  shipToState: string | null;
  method: Extract<PaymentPlan, { kind: "pay" }>["method"] | null;
  lines: PlannedLine[];
  payable: CheckoutSummary;
  approvedStates: string[];
  terms: CheckoutTerms;
};

export function checkoutView(
  summary: CheckoutSummary,
  result: CheckoutPlanResult,
  shipToState: string | null,
): CheckoutView {
  const reasons = new Map(
    result.plan.removed.map((line) => [line.skuId as string, line.reason]),
  );
  const lines = summary.items.map((item) => ({
    ...item,
    removed: reasons.get(item.skuId) ?? null,
  }));
  return {
    shipToState,
    method: result.plan.kind === "pay" ? result.plan.method : null,
    lines,
    payable: summarize(
      lines.filter((line) => line.removed === null),
      summary.missingPriceKeys,
    ),
    approvedStates: result.approvedStates,
    terms: result.terms ?? null,
  };
}

export class CheckoutPlanUnavailable extends Error {
  constructor() {
    super("The payment plan could not be loaded.");
    this.name = "CheckoutPlanUnavailable";
  }
}

/**
 * Prices the cart and asks Convex, as the signed-in shopper, how it pays when
 * shipped to `shipToState`. The shopper's token loads while the cart prices.
 * Throws CheckoutPlanUnavailable when only the plan failed.
 */
export async function loadCheckout(
  cart: Cart,
  shipToState: string | null,
): Promise<{ summary: CheckoutSummary; view: CheckoutView }> {
  const shopper = getShopperConvexClient().catch(() => null);
  const summary = await getCheckoutSummary(cart);
  const client = await shopper;
  if (!client) throw new CheckoutPlanUnavailable();
  const state = shipToState?.trim().toUpperCase() || null;
  try {
    const result = await client.query(api.commerce.checkoutPlan, {
      skuIds: summary.items.map((item) => item.skuId as Id<"skus">),
      shipToState: state,
    });
    return { summary, view: checkoutView(summary, result, state) };
  } catch {
    throw new CheckoutPlanUnavailable();
  }
}
