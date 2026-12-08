import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import type { FunctionReturnType } from "convex/server";

import {
  summarize,
  type CheckoutLineItem,
  type CheckoutSummary,
} from "@/lib/cart/checkout";
import { getShopperConvexClient } from "@/lib/convex/client";

type CheckoutPlanResult = FunctionReturnType<typeof api.commerce.checkoutPlan>;
export type PaymentPlan = CheckoutPlanResult["plan"];
export type RemovedReason = PaymentPlan["removed"][number]["reason"];

/** A cart line, and why the buyer may not order it when the plan removed it. */
export type PlannedLine = CheckoutLineItem & { removed: RemovedReason | null };

/**
 * What checkout shows and charges for one ship-to state. `payable` sums only
 * the lines the buyer may order, so both payment paths charge or invoice it.
 */
export type CheckoutView = {
  shipToState: string | null;
  method: "card" | "invoice" | null;
  lines: PlannedLine[];
  payable: CheckoutSummary;
  approvedStates: string[];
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
  };
}

export class CheckoutPlanUnavailable extends Error {
  constructor() {
    super("The payment plan could not be loaded.");
    this.name = "CheckoutPlanUnavailable";
  }
}

/** Asks Convex, as the signed-in shopper, how this cart pays when shipped to `shipToState`. */
export async function loadCheckoutView(
  summary: CheckoutSummary,
  shipToState: string | null,
): Promise<CheckoutView> {
  const state = shipToState?.trim().toUpperCase() || null;
  const client = await getShopperConvexClient();
  if (!client) throw new CheckoutPlanUnavailable();
  try {
    const result = await client.query(api.commerce.checkoutPlan, {
      skuIds: summary.items.map((item) => item.skuId as Id<"skus">),
      shipToState: state,
    });
    return checkoutView(summary, result, state);
  } catch {
    throw new CheckoutPlanUnavailable();
  }
}
