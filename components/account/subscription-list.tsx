"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  cancelSubscriptionAction,
  pauseSubscriptionAction,
  resumeSubscriptionAction,
  updateSubscriptionFrequencyAction,
  updateSubscriptionQuantityAction,
} from "@/app/actions/subscriptions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  formatNextDeliveryDate,
  formatSubscriptionFrequency,
  SUBSCRIPTION_FREQUENCY_OPTIONS,
  type SubscriptionFrequency,
} from "@/lib/cart/subscribe";
import {
  formatOrderDate,
  formatOrderStatus,
  membershipStatusVariant,
} from "@/lib/commerce/format";
import type { PortalSubscription } from "@/lib/payload/commerce-types";
import { formatPrice } from "@/lib/utils";

type SubscriptionListProps = {
  subscriptions: PortalSubscription[];
  emptyMessage?: string;
};

export function SubscriptionList({
  subscriptions,
  emptyMessage = "No Subscribe & Save standing orders yet.",
}: SubscriptionListProps) {
  if (subscriptions.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface px-5 py-8 text-center">
        <p className="font-display text-sm text-ink-secondary">{emptyMessage}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-2">
          <Link
            href="/products"
            className="inline-flex font-display text-sm font-medium text-primary hover:underline"
          >
            Browse catalog
          </Link>
          <Link
            href="/account/orders"
            className="inline-flex font-display text-sm font-medium text-primary hover:underline"
          >
            View orders
          </Link>
        </div>
      </div>
    );
  }

  return (
    <ul className="space-y-4">
      {subscriptions.map((subscription) => (
        <SubscriptionCard key={subscription.id} subscription={subscription} />
      ))}
    </ul>
  );
}

function SubscriptionCard({
  subscription,
}: {
  subscription: PortalSubscription;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const isCancelled = subscription.status === "cancelled";
  const isPaused = subscription.status === "paused";

  function runAction(
    action: () => Promise<{ ok: true } | { ok: false; error: string }>,
  ) {
    setMessage(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <li className="rounded-lg border border-border bg-bg px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {subscription.productSlug ? (
            <Link
              href={`/products/${subscription.productSlug}`}
              className="font-display text-sm font-semibold text-ink hover:text-primary"
            >
              {subscription.name}
            </Link>
          ) : (
            <p className="font-display text-sm font-semibold text-ink">
              {subscription.name}
            </p>
          )}
          <p className="mt-1 font-display text-xs text-muted">
            Qty {subscription.quantity}
            {subscription.sku ? ` · SKU ${subscription.sku}` : ""}
            {subscription.unitPrice != null
              ? ` · ${formatPrice(subscription.unitPrice)} each`
              : ""}
            {subscription.discountPercent
              ? ` · ${subscription.discountPercent}% off`
              : ""}
          </p>
        </div>
        <Badge variant={membershipStatusVariant(subscription.status)}>
          {formatOrderStatus(subscription.status)}
        </Badge>
      </div>

      <dl className="mt-4 grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="font-display text-xs text-muted">Frequency</dt>
          <dd className="mt-1 font-display text-sm text-ink">
            {formatSubscriptionFrequency(subscription.frequency)}
          </dd>
        </div>
        <div>
          <dt className="font-display text-xs text-muted">Next delivery</dt>
          <dd className="mt-1 font-display text-sm text-ink">
            {isCancelled
              ? "—"
              : isPaused
                ? "Paused"
                : formatNextDeliveryDate(subscription.nextDeliveryAt ?? "")}
          </dd>
        </div>
        <div>
          <dt className="font-display text-xs text-muted">Started</dt>
          <dd className="mt-1 font-display text-sm text-ink">
            {formatOrderDate(subscription.startedAt)}
          </dd>
        </div>
      </dl>

      {!isCancelled ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor={`qty-${subscription.id}`}>
            Quantity for {subscription.name}
          </label>
          <div className="flex items-center gap-2">
            <span className="font-display text-xs text-muted">Qty</span>
            <input
              id={`qty-${subscription.id}`}
              type="number"
              min={1}
              max={999}
              defaultValue={subscription.quantity}
              disabled={isPending}
              className="h-10 w-20 rounded-md border border-border bg-bg px-3 font-display text-sm text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              onBlur={(event) => {
                const quantity = Number.parseInt(event.target.value, 10);
                if (
                  !Number.isFinite(quantity) ||
                  quantity === subscription.quantity
                ) {
                  event.target.value = String(subscription.quantity);
                  return;
                }
                runAction(() =>
                  updateSubscriptionQuantityAction(subscription.id, quantity),
                );
              }}
            />
          </div>

          <label className="sr-only" htmlFor={`freq-${subscription.id}`}>
            Delivery frequency for {subscription.name}
          </label>
          <select
            id={`freq-${subscription.id}`}
            className="h-10 rounded-md border border-border bg-bg px-3 font-display text-sm text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            defaultValue={subscription.frequency}
            disabled={isPending}
            onChange={(event) => {
              const frequency = event.target.value as SubscriptionFrequency;
              runAction(() =>
                updateSubscriptionFrequencyAction(subscription.id, frequency),
              );
            }}
          >
            {SUBSCRIPTION_FREQUENCY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          {isPaused ? (
            <Button
              type="button"
              size="sm"
              disabled={isPending}
              onClick={() =>
                runAction(() => resumeSubscriptionAction(subscription.id))
              }
            >
              Resume
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isPending}
              onClick={() =>
                runAction(() => pauseSubscriptionAction(subscription.id))
              }
            >
              Pause
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isPending}
            onClick={() =>
              runAction(() => cancelSubscriptionAction(subscription.id))
            }
          >
            Cancel
          </Button>
        </div>
      ) : null}

      {message ? (
        <p className="mt-3 font-display text-xs text-danger">{message}</p>
      ) : null}
    </li>
  );
}

type SubscriptionSummaryProps = {
  subscriptions: PortalSubscription[];
};

export function SubscriptionSummary({
  subscriptions,
}: SubscriptionSummaryProps) {
  const active = subscriptions.filter(
    (subscription) => subscription.status !== "cancelled",
  );

  if (active.length === 0) {
    return null;
  }

  return (
    <section className="rounded-lg border border-border bg-bg p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">
            Subscribe &amp; Save
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Standing orders on weekly, biweekly, or monthly delivery.
          </p>
        </div>
        <Link
          href="/account/subscriptions"
          className="font-display text-sm font-medium text-primary hover:underline"
        >
          Manage
        </Link>
      </div>
      <ul className="mt-4 space-y-3">
        {active.slice(0, 3).map((subscription) => (
          <li
            key={subscription.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface px-4 py-3"
          >
            <div>
              <p className="font-display text-sm font-semibold text-ink">
                {subscription.name}
              </p>
              <p className="mt-1 font-display text-xs text-muted">
                {formatSubscriptionFrequency(subscription.frequency)}
                {subscription.status === "active" && subscription.nextDeliveryAt
                  ? ` · Next ${formatNextDeliveryDate(subscription.nextDeliveryAt)}`
                  : ""}
              </p>
            </div>
            <Badge variant={membershipStatusVariant(subscription.status)}>
              {formatOrderStatus(subscription.status)}
            </Badge>
          </li>
        ))}
      </ul>
    </section>
  );
}
