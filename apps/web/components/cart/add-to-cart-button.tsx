"use client";

import { changeBrowserCart } from "@/lib/cart/browser";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { addToCartAction } from "@/app/actions/cart";
import { Button } from "@/components/ui/button";
import type { PurchaseType, SubscriptionFrequency } from "@/lib/cart/subscribe";
import { cn } from "@/lib/utils";

type AddToCartButtonProps = {
  productId: string;
  slug: string;
  title: string;
  sku?: string | null;
  variationWooCommerceId?: number | null;
  quantity?: number;
  purchaseType?: PurchaseType;
  subscriptionFrequency?: SubscriptionFrequency | null;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "secondary";
  className?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  children?: React.ReactNode;
};

export function AddToCartButton({
  productId,
  slug,
  title,
  sku,
  variationWooCommerceId,
  quantity = 1,
  purchaseType = "one_time",
  subscriptionFrequency = null,
  disabled = false,
  size = "md",
  variant = "primary",
  className,
  ariaLabel,
  ariaDescribedBy,
  children,
}: AddToCartButtonProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);
  const [isPending, startTransition] = useTransition();
  const resetTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) {
        window.clearTimeout(resetTimer.current);
      }
    };
  }, []);

  function showAddedState() {
    setJustAdded(true);

    if (resetTimer.current) {
      window.clearTimeout(resetTimer.current);
    }

    resetTimer.current = window.setTimeout(() => {
      setJustAdded(false);
      resetTimer.current = null;
    }, 1400);
  }

  const idleLabel =
    children ??
    (purchaseType === "subscribe" ? "Subscribe & Save" : "Add to cart");

  return (
    <div className={cn("min-w-0", className)}>
      <Button
        type="button"
        size={size}
        variant={variant}
        className={cn("cart-add-button w-full", justAdded && "text-bg")}
        data-status={justAdded ? "added" : "idle"}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        disabled={disabled || isPending}
        onClick={() => {
          setMessage(null);
          setJustAdded(false);
          startTransition(async () => {
            const result = await changeBrowserCart(() =>
              addToCartAction({
                productId,
                slug,
                title,
                sku,
                variationWooCommerceId,
                quantity,
                purchaseType,
                subscriptionFrequency:
                  purchaseType === "subscribe" ? subscriptionFrequency : null,
              }),
            );

            if (result.ok) {
              showAddedState();
              router.refresh();
              return;
            }

            setMessage(result.error);
          });
        }}
      >
        {isPending ? "Adding…" : justAdded ? "Added" : idleLabel}
      </Button>
      <p className="sr-only" role="status" aria-live="polite">
        {justAdded
          ? purchaseType === "subscribe"
            ? `${title} added with the Subscribe & Save discount.`
            : `${title} added to cart.`
          : ""}
      </p>
      {message ? (
        <p
          role="alert"
          className="mt-2 text-pretty font-display text-xs text-danger"
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
