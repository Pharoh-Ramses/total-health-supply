"use server";

import { getCustomerSession } from "@/lib/commerce/customer-session";

export type SubscriptionActionResult =
  | { ok: true }
  | { ok: false; error: string };

export async function pauseSubscriptionAction(
  _subscriptionId: string,
): Promise<SubscriptionActionResult> {
  const session = await getCustomerSession();
  if (!session.matched) {
    return {
      ok: false,
      error: "We could not match your account to order history.",
    };
  }
  return {
    ok: false,
    error: "Subscribe & Save management will return with the WMS catalog.",
  };
}

export async function resumeSubscriptionAction(
  subscriptionId: string,
): Promise<SubscriptionActionResult> {
  return pauseSubscriptionAction(subscriptionId);
}

export async function cancelSubscriptionAction(
  subscriptionId: string,
): Promise<SubscriptionActionResult> {
  return pauseSubscriptionAction(subscriptionId);
}

export async function updateSubscriptionQuantityAction(
  subscriptionId: string,
  _quantity: number,
): Promise<SubscriptionActionResult> {
  return pauseSubscriptionAction(subscriptionId);
}

export async function updateSubscriptionFrequencyAction(
  subscriptionId: string,
  _frequency: "weekly" | "biweekly" | "monthly",
): Promise<SubscriptionActionResult> {
  return pauseSubscriptionAction(subscriptionId);
}
