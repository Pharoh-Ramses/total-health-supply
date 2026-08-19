"use server";

import { revalidatePath } from "next/cache";

import { getCustomerSession } from "@/lib/commerce/customer-session";
import {
  getNextDeliveryDate,
  type SubscriptionFrequency,
} from "@/lib/cart/subscribe";
import { getPayloadClient } from "@/lib/payload/client";
import { getSubscriptionForCustomer } from "@/lib/payload/commerce-queries";
import { getRelationId } from "@/lib/payload/mappers";
import type { Subscription } from "@/payload-types";

export type SubscriptionActionResult =
  | { ok: true }
  | { ok: false; error: string };

async function requireOwnedSubscription(subscriptionId: string) {
  const session = await getCustomerSession();
  if (!session.matched) {
    return {
      ok: false as const,
      error: "We could not match your account to order history.",
    };
  }

  const subscription = await getSubscriptionForCustomer(
    subscriptionId,
    session.customer.id,
  );

  if (!subscription) {
    return { ok: false as const, error: "Subscription not found." };
  }

  return { ok: true as const, session, subscription };
}

export async function pauseSubscriptionAction(
  subscriptionId: string,
): Promise<SubscriptionActionResult> {
  const owned = await requireOwnedSubscription(subscriptionId);
  if (!owned.ok) {
    return owned;
  }

  if (owned.subscription.status === "cancelled") {
    return { ok: false, error: "Cancelled subscriptions cannot be paused." };
  }

  const payload = await getPayloadClient();
  await payload.update({
    collection: "subscriptions",
    id: subscriptionId,
    overrideAccess: true,
    data: {
      status: "paused",
      pausedAt: new Date().toISOString(),
    },
  });

  revalidatePath("/account");
  revalidatePath("/account/subscriptions");

  return { ok: true };
}

export async function resumeSubscriptionAction(
  subscriptionId: string,
): Promise<SubscriptionActionResult> {
  const owned = await requireOwnedSubscription(subscriptionId);
  if (!owned.ok) {
    return owned;
  }

  if (owned.subscription.status === "cancelled") {
    return { ok: false, error: "Cancelled subscriptions cannot be resumed." };
  }

  const frequency = owned.subscription.frequency as SubscriptionFrequency;
  const payload = await getPayloadClient();
  await payload.update({
    collection: "subscriptions",
    id: subscriptionId,
    overrideAccess: true,
    data: {
      status: "active",
      pausedAt: null,
      nextDeliveryAt: getNextDeliveryDate(frequency).toISOString(),
    },
  });

  revalidatePath("/account");
  revalidatePath("/account/subscriptions");

  return { ok: true };
}

export async function cancelSubscriptionAction(
  subscriptionId: string,
): Promise<SubscriptionActionResult> {
  const owned = await requireOwnedSubscription(subscriptionId);
  if (!owned.ok) {
    return owned;
  }

  if (owned.subscription.status === "cancelled") {
    return { ok: true };
  }

  const payload = await getPayloadClient();
  await payload.update({
    collection: "subscriptions",
    id: subscriptionId,
    overrideAccess: true,
    data: {
      status: "cancelled",
      cancelledAt: new Date().toISOString(),
    },
  });

  revalidatePath("/account");
  revalidatePath("/account/subscriptions");

  return { ok: true };
}

export async function updateSubscriptionFrequencyAction(
  subscriptionId: string,
  frequency: SubscriptionFrequency,
): Promise<SubscriptionActionResult> {
  const owned = await requireOwnedSubscription(subscriptionId);
  if (!owned.ok) {
    return owned;
  }

  if (owned.subscription.status === "cancelled") {
    return {
      ok: false,
      error: "Cancelled subscriptions cannot change frequency.",
    };
  }

  const payload = await getPayloadClient();
  const existing = (await payload.findByID({
    collection: "subscriptions",
    id: subscriptionId,
    depth: 0,
    overrideAccess: true,
  })) as Subscription | null;

  if (!existing || getRelationId(existing.customer) !== owned.session.customer.id) {
    return { ok: false, error: "Subscription not found." };
  }

  await payload.update({
    collection: "subscriptions",
    id: subscriptionId,
    overrideAccess: true,
    data: {
      frequency,
      nextDeliveryAt:
        owned.subscription.status === "active"
          ? getNextDeliveryDate(frequency).toISOString()
          : existing.nextDeliveryAt,
    },
  });

  revalidatePath("/account");
  revalidatePath("/account/subscriptions");

  return { ok: true };
}

export async function updateSubscriptionQuantityAction(
  subscriptionId: string,
  quantity: number,
): Promise<SubscriptionActionResult> {
  const owned = await requireOwnedSubscription(subscriptionId);
  if (!owned.ok) {
    return owned;
  }

  if (owned.subscription.status === "cancelled") {
    return {
      ok: false,
      error: "Cancelled subscriptions cannot change quantity.",
    };
  }

  const nextQuantity = Math.floor(quantity);
  if (!Number.isFinite(nextQuantity) || nextQuantity < 1) {
    return { ok: false, error: "Quantity must be at least 1." };
  }

  if (nextQuantity > 999) {
    return { ok: false, error: "Quantity cannot exceed 999." };
  }

  const payload = await getPayloadClient();
  await payload.update({
    collection: "subscriptions",
    id: subscriptionId,
    overrideAccess: true,
    data: { quantity: nextQuantity },
  });

  revalidatePath("/account");
  revalidatePath("/account/subscriptions");

  return { ok: true };
}
