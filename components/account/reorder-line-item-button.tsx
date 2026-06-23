"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { addToCartAction } from "@/app/actions/cart";
import { Button } from "@/components/ui/button";
import type { PortalOrderLineItem } from "@/lib/payload/commerce-types";

type ReorderLineItemButtonProps = {
  line: PortalOrderLineItem;
  label?: string;
  size?: "sm" | "md";
};

export function ReorderLineItemButton({
  line,
  label = "Buy again",
  size = "sm",
}: ReorderLineItemButtonProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!line.canReorder || !line.productId || !line.productSlug) {
    return null;
  }

  return (
    <div>
      <Button
        type="button"
        size={size}
        disabled={isPending}
        onClick={() => {
          setMessage(null);
          startTransition(async () => {
            const result = await addToCartAction({
              productId: line.productId!,
              slug: line.productSlug!,
              title: line.name,
              sku: line.sku,
              variationWooCommerceId: line.variationWooCommerceId,
              quantity: line.quantity,
            });

            if (result.ok) {
              router.push("/cart");
              router.refresh();
              return;
            }

            setMessage(result.error);
          });
        }}
      >
        {isPending ? "Adding…" : label}
      </Button>
      {message ? (
        <p className="mt-2 max-w-xs text-pretty font-display text-xs text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
