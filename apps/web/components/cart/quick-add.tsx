"use client";

import { useState } from "react";

import { AddToCartButton } from "@/components/cart/add-to-cart-button";
import { Input } from "@/components/ui/input";
import type { ProductListItem } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";

const MAX_QUANTITY = 999;

export function QuickAdd({
  product,
  className,
}: {
  product: Pick<ProductListItem, "_id" | "slug" | "title" | "sku">;
  className?: string;
}) {
  const [quantity, setQuantity] = useState(1);

  return (
    <div className={cn("relative z-10 flex items-start gap-2", className)}>
      <label className="sr-only" htmlFor={`qty-${product._id}`}>
        Quantity of {product.title}
      </label>
      <Input
        id={`qty-${product._id}`}
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_QUANTITY}
        value={quantity}
        onChange={(event) => {
          const next = Math.trunc(Number(event.target.value));
          setQuantity(Number.isFinite(next) ? Math.min(Math.max(next, 1), MAX_QUANTITY) : 1);
        }}
        inputSize="sm"
        className="w-16 px-2 text-center tabular-nums"
      />
      <AddToCartButton
        productId={product._id}
        slug={product.slug}
        title={product.title}
        sku={product.sku}
        quantity={quantity}
        size="sm"
        variant="secondary"
        className="w-[5.5rem]"
      >
        Add
      </AddToCartButton>
    </div>
  );
}
