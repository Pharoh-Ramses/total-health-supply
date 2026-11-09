"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import {
  clearCartAction,
  removeCartItemAction,
  updateCartItemQuantityAction,
} from "@/app/actions/cart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatSubscriptionFrequency,
  SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
} from "@/lib/cart/subscribe";
import type { CheckoutLineItem } from "@/lib/cart/checkout";
import { formatMoneyFromCents } from "@/lib/square/money";
import type { CartItem } from "@/lib/cart/types";

type CartLineItemRowProps = {
  item: CartItem;
  pricing?: CheckoutLineItem;
};

export function CartLineItemRow({ item, pricing }: CartLineItemRowProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const isSubscribe = item.purchaseType === "subscribe";

  return (
    <li className="flex flex-col gap-4 border-b border-border px-5 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <Link
          href={`/products/${item.slug}`}
          className="font-display text-sm font-semibold text-ink hover:text-primary"
        >
          {item.title}
        </Link>
        {item.sku ? (
          <p className="mt-1 font-display text-xs text-muted">SKU {item.sku}</p>
        ) : null}
        {pricing ? (
          <div className="mt-2 text-sm text-ink">
            <p>
              {formatMoneyFromCents(pricing.unitPriceCents)} per ordered unit ·{" "}
              <strong>{formatMoneyFromCents(pricing.lineTotalCents)}</strong>
            </p>
            <p className="mt-1 text-xs text-muted">
              {pricing.packaging
                ? `Packaging: ${pricing.packaging}`
                : "Selling unit unconfirmed"}
            </p>
          </div>
        ) : (
          <p role="alert" className="mt-2 text-sm text-danger">
            Price unavailable — remove this item or contact customer care before
            checkout.
          </p>
        )}
        {isSubscribe ? (
          <p className="mt-1 font-display text-xs text-accent">
            Subscribe &amp; Save ·{" "}
            {formatSubscriptionFrequency(item.subscriptionFrequency)} ·{" "}
            {SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT}% off
          </p>
        ) : (
          <p className="mt-1 font-display text-xs text-muted">
            One-time purchase
          </p>
        )}
      </div>

      <div className="flex items-center gap-3">
        <label className="sr-only" htmlFor={`cart-qty-${item.key}`}>
          Quantity for {item.title}
        </label>
        <Input
          id={`cart-qty-${item.key}`}
          type="number"
          min={1}
          max={999}
          inputSize="sm"
          className="w-20 text-center"
          defaultValue={item.quantity}
          disabled={isPending}
          onBlur={(event) => {
            const nextQuantity = Math.max(1, Number(event.target.value) || 1);
            if (nextQuantity === item.quantity) {
              return;
            }

            startTransition(async () => {
              await updateCartItemQuantityAction(item.key, nextQuantity);
              router.refresh();
            });
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isPending}
          onClick={() => {
            startTransition(async () => {
              await removeCartItemAction(item.key);
              router.refresh();
            });
          }}
        >
          Remove
        </Button>
      </div>
    </li>
  );
}

type CartActionsProps = {
  itemCount: number;
  canCheckout?: boolean;
};

export function CartActions({
  itemCount,
  canCheckout = true,
}: CartActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  if (itemCount === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {canCheckout && (
        <Link
          href="/checkout"
          className="inline-flex h-11 w-full sm:w-auto sm:ml-auto items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Checkout
        </Link>
      )}
      <Link
        href="/products"
        className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-surface px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface-raised"
      >
        Continue shopping
      </Link>
      <Button
        type="button"
        variant="secondary"
        disabled={isPending}
        onClick={() => {
          if (!window.confirm("Remove all items from your cart?")) return;
          startTransition(async () => {
            await clearCartAction();
            router.refresh();
          });
        }}
      >
        Clear cart
      </Button>
    </div>
  );
}
