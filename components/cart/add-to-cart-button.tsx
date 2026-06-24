"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { addToCartAction } from "@/app/actions/cart";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type AddToCartButtonProps = {
  productId: string;
  slug: string;
  title: string;
  sku?: string | null;
  variationWooCommerceId?: number | null;
  quantity?: number;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
  children?: React.ReactNode;
};

export function AddToCartButton({
  productId,
  slug,
  title,
  sku,
  variationWooCommerceId,
  quantity = 1,
  disabled = false,
  size = "md",
  className,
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

  return (
    <div className={className}>
      <Button
        type="button"
        size={size}
        className={cn("cart-add-button w-full", justAdded && "text-bg")}
        data-status={justAdded ? "added" : "idle"}
        disabled={disabled || isPending}
        onClick={() => {
          setMessage(null);
          setJustAdded(false);
          startTransition(async () => {
            const result = await addToCartAction({
              productId,
              slug,
              title,
              sku,
              variationWooCommerceId,
              quantity,
            });

            if (result.ok) {
              showAddedState();
              router.refresh();
              return;
            }

            setMessage(result.error);
          });
        }}
      >
        {isPending ? "Adding…" : justAdded ? "Added" : (children ?? "Add to cart")}
      </Button>
      <p
        className={cn(
          "mt-2 font-display text-xs text-accent transition-[opacity,transform] duration-[var(--duration-normal)] ease-[var(--ease-out)] motion-reduce:transition-none",
          justAdded
            ? "translate-y-0 opacity-100"
            : "pointer-events-none -translate-y-1 opacity-0",
        )}
        role="status"
        aria-live="polite"
      >
        {justAdded ? "Added to cart. Cart count updated." : ""}
      </p>
      {message ? (
        <p className="mt-2 text-pretty font-display text-xs text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
