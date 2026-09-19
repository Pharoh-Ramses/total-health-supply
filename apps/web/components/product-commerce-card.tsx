"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { AddToCartButton } from "@/components/cart/add-to-cart-button";
import { ProductVariantHint } from "@/components/product-variant-hint";
import { StockBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatListPrice,
  formatVariationCountLabel,
  isVariableProduct,
} from "@/lib/catalog/product-variants";
import type { ProductListItem } from "@/lib/catalog/types";
import { formatPrice } from "@/lib/utils";

type ProductCommerceCardProps = {
  product: ProductListItem;
  priority?: boolean;
};

export function ProductCommerceCard({
  product,
  priority = false,
}: ProductCommerceCardProps) {
  const [quantity, setQuantity] = useState(1);
  const isVariable = isVariableProduct(product);
  const outOfStock = product.stockStatus === "outofstock";
  const optionLabel =
    isVariable && product.variationCount
      ? `Select ${formatVariationCountLabel(product.variationCount).toLowerCase()}`
      : "Select options";

  return (
    <article className="flex h-full flex-col rounded-xl border border-border bg-bg transition-[border-color,box-shadow,transform] duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--shadow-dropdown)] motion-reduce:transform-none">
      <Link
        href={`/products/${product.slug}`}
        className="relative block aspect-square overflow-hidden rounded-t-xl bg-surface"
      >
        {product.imageUrl ? (
          <Image
            src={product.imageUrl}
            alt={product.imageAlt ?? product.title}
            fill
            sizes="(max-width: 640px) 50vw, 280px"
            priority={priority}
            className="object-contain p-4"
          />
        ) : (
          <div className="flex size-full items-center justify-center font-display text-xs text-muted">
            No image
          </div>
        )}
        {product.onSale && (
          <span className="absolute left-3 top-3 rounded-sm bg-danger px-2 py-0.5 font-display text-xs font-medium text-bg">
            Sale
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3>
            <Link
              href={`/products/${product.slug}`}
              className="line-clamp-2 font-display text-sm font-semibold leading-snug text-ink hover:text-primary"
            >
              {product.title}
            </Link>
          </h3>
          {product.sku && !isVariable && (
            <p className="mt-1 font-display text-xs text-muted">
              SKU {product.sku}
            </p>
          )}
          <ProductVariantHint product={product} className="mt-1" />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="font-display text-lg font-semibold text-ink">
              {formatListPrice(product)}
            </p>
            {product.onSale && product.regularPrice != null && (
              <p className="font-display text-xs text-muted line-through">
                {formatPrice(product.regularPrice)}
              </p>
            )}
          </div>
          <StockBadge status={product.stockStatus} />
        </div>

        <div className="mt-auto flex flex-col gap-2 pt-1">
          {!isVariable && (
            <div className="flex items-center gap-2">
              <label
                className="shrink-0 font-display text-xs text-muted"
                htmlFor={`qty-${product._id}`}
              >
                Qty
              </label>
              <Input
                id={`qty-${product._id}`}
                type="number"
                min={1}
                max={999}
                value={quantity}
                onChange={(event) =>
                  setQuantity(Math.max(1, Number(event.target.value) || 1))
                }
                inputSize="sm"
                className="!w-16 max-w-16 px-2 text-center"
                disabled={outOfStock}
              />
            </div>
          )}
          {isVariable ? (
            <Link href={`/products/${product.slug}`} className="w-full">
              <Button
                variant="secondary"
                size="sm"
                className="w-full whitespace-nowrap"
                type="button"
              >
                {optionLabel}
              </Button>
            </Link>
          ) : (
            <AddToCartButton
              productId={product._id}
              slug={product.slug}
              title={product.title}
              sku={product.sku}
              quantity={quantity}
              disabled={outOfStock}
              size="sm"
              className="w-full"
            >
              {outOfStock ? "Out of stock" : "Add to cart"}
            </AddToCartButton>
          )}
        </div>
      </div>
    </article>
  );
}
