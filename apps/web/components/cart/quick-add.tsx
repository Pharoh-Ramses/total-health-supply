"use client";

import { useState } from "react";

import { AddToCartButton } from "@/components/cart/add-to-cart-button";
import { QuantityError, QuantityInput } from "@/components/ui/quantity-input";
import type { ProductListItem } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";

export function QuickAdd({
  product,
  className,
}: {
  product: Pick<ProductListItem, "_id" | "slug" | "title" | "sku" | "sellingUnit">;
  className?: string;
}) {
  const [quantity, setQuantity] = useState(1);
  const [invalid, setInvalid] = useState(false);
  const inputId = `qty-${product._id}`;
  const name = product.sellingUnit
    ? `${product.title} (${product.sellingUnit})`
    : product.sku
      ? `${product.title} (SKU ${product.sku})`
      : product.title;

  return (
    <div className={cn("relative z-10 flex min-w-0 flex-col gap-1.5", className)}>
      <div className="flex min-w-0 items-start gap-1.5 sm:gap-2">
        <QuantityInput
          id={inputId}
          label={`Quantity of ${name}`}
          value={quantity}
          onChange={setQuantity}
          onInvalidChange={setInvalid}
          size="sm"
          className="w-12 shrink-0 sm:w-14"
        />
        <AddToCartButton
          productId={product._id}
          slug={product.slug}
          title={product.title}
          sku={product.sku}
          quantity={quantity}
          size="sm"
          variant="secondary"
          disabled={invalid}
          ariaLabel={`Add ${name} to cart`}
          className="min-w-0 flex-1 [&_button]:h-10 [&_button]:px-2 sm:[&_button]:h-9 sm:[&_button]:px-3.5"
        >
          Add
        </AddToCartButton>
      </div>
      {invalid ? <QuantityError id={inputId} /> : null}
    </div>
  );
}
