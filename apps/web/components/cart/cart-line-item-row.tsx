"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import {
  clearCartAction,
  removeCartItemAction,
  updateCartItemQuantityAction,
} from "@/app/actions/cart";
import { ProductImage } from "@/components/product-card";
import { Badge } from "@/components/ui/badge";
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
  const isSubscribe =
    (pricing?.purchaseType ?? item.purchaseType) === "subscribe";
  const subscribeRefused =
    pricing?.prescription && item.purchaseType === "subscribe";

  return (
    <li
      className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-4 gap-y-3 py-5 transition-opacity data-[pending=true]:opacity-60 sm:grid-cols-[72px_minmax(0,1fr)_auto]"
      data-pending={isPending}
    >
      <ProductImage
        src={pricing?.imageUrl ?? null}
        alt=""
        size={72}
        className="row-span-2 sm:row-span-1"
      />
      <div className="min-w-0">
        <Link
          href={`/products/${item.slug}`}
          className="block font-display text-sm font-semibold leading-snug text-ink hover:text-primary sm:text-[0.9375rem]"
        >
          {item.title}
        </Link>
        <p className="mt-1 font-display text-xs leading-relaxed text-muted">
          {[
            item.sku ? `SKU ${item.sku}` : null,
            pricing
              ? (pricing.packaging ?? "Selling unit unconfirmed")
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {pricing?.prescription ? (
          <div className="mt-1.5">
            <Badge variant="neutral">Prescription</Badge>
          </div>
        ) : null}
        {subscribeRefused ? (
          <p className="mt-1 font-display text-xs text-ink-secondary">
            Prescription products are ordered one time. Subscribe &amp; Save
            doesn&apos;t apply.
          </p>
        ) : null}
        {isSubscribe ? (
          <p className="mt-1 font-display text-xs text-accent">
            Subscribe &amp; Save ·{" "}
            {formatSubscriptionFrequency(item.subscriptionFrequency)}
            {pricing?.priceKind === "company"
              ? " · Company price"
              : ` · ${SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT}% off`}
          </p>
        ) : pricing?.priceKind === "company" ? (
          <p className="mt-1 font-display text-xs text-accent">Company price</p>
        ) : null}
        {!pricing ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            Price unavailable. Remove this item or contact customer care before
            checkout.
          </p>
        ) : null}
        <div className="mt-3 flex items-center gap-3">
          <label className="sr-only" htmlFor={`cart-qty-${item.key}`}>
            Quantity for {item.title}
          </label>
          <Input
            id={`cart-qty-${item.key}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            inputSize="sm"
            className="w-16 px-2 text-center tabular-nums"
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
          <button
            type="button"
            disabled={isPending}
            className="font-display text-sm text-ink-secondary underline-offset-4 hover:text-danger hover:underline disabled:opacity-50"
            onClick={() => {
              startTransition(async () => {
                await removeCartItemAction(item.key);
                router.refresh();
              });
            }}
          >
            Remove
          </button>
        </div>
      </div>
      {pricing ? (
        <div className="col-start-2 font-display tabular-nums sm:col-start-3 sm:text-right">
          <p className="font-semibold text-ink">
            {formatMoneyFromCents(pricing.lineTotalCents)}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {formatMoneyFromCents(pricing.unitPriceCents)} each
          </p>
        </div>
      ) : null}
    </li>
  );
}

export function ClearCartButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={isPending}
      className="font-display text-sm text-ink-secondary underline-offset-4 hover:text-danger hover:underline disabled:opacity-50"
      onClick={() => {
        if (!window.confirm("Remove all items from your cart?")) return;
        startTransition(async () => {
          await clearCartAction();
          router.refresh();
        });
      }}
    >
      Clear cart
    </button>
  );
}
