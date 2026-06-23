"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { addToCartAction } from "@/app/actions/cart";
import { Button } from "@/components/ui/button";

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
  const [isPending, startTransition] = useTransition();

  return (
    <div className={className}>
      <Button
        type="button"
        size={size}
        className="w-full"
        disabled={disabled || isPending}
        onClick={() => {
          setMessage(null);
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
              router.refresh();
              return;
            }

            setMessage(result.error);
          });
        }}
      >
        {isPending ? "Adding…" : (children ?? "Add to cart")}
      </Button>
      {message ? (
        <p className="mt-2 text-pretty font-display text-xs text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
