"use client";

import { QuickAdd } from "@/components/cart/quick-add";
import { RxAccessLink, RxOnlyPrice, useRxView } from "@/components/rx-prices";
import {
  formatListPrice,
  isVariableProduct,
} from "@/lib/catalog/product-variants";
import { withListPrice } from "@/lib/catalog/rx-price";
import type { ProductListItem } from "@/lib/catalog/types";
import { cn, formatPrice } from "@/lib/utils";

export function CardPrice({
  product: listed,
  className = "",
  inlineUnit = false,
}: {
  product: ProductListItem;
  className?: string;
  inlineUnit?: boolean;
}) {
  const rx = useRxView(listed);
  if (rx.kind === "rx_only") {
    return <RxOnlyPrice className={cn("leading-snug", className)} />;
  }
  const product = rx.kind === "priced" ? withListPrice(listed, rx.product) : listed;

  return (
    <p className={cn("font-display tabular-nums", className)}>
      <span className="font-semibold text-ink">{formatListPrice(product)}</span>
      {product.onSale && product.regularPrice != null && (
        <span className="ml-2 text-xs text-muted line-through">
          <span className="sr-only">Regular price </span>
          {formatPrice(product.regularPrice)}
        </span>
      )}
      {product.sellingUnit ? (
        <span
          className={cn(
            "text-xs font-medium text-ink-secondary",
            inlineUnit ? "ml-1.5 inline-block" : "block",
          )}
        >
          <span className="sr-only">Sold as </span>
          {product.sellingUnit}
        </span>
      ) : null}
    </p>
  );
}

export function CardPurchase({
  product,
  className,
}: {
  product: ProductListItem;
  className?: string;
}) {
  const rx = useRxView(product);
  if (rx.kind === "rx_only") {
    return <RxAccessLink className={className} />;
  }
  if (isVariableProduct(product)) {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-flex h-10 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-border bg-surface px-2 font-display text-[0.8125rem] font-medium text-ink transition-colors group-hover:bg-surface-raised sm:h-9 sm:gap-1.5 sm:px-3 sm:text-sm",
          className,
        )}
      >
        Choose options
        <svg
          viewBox="0 0 16 16"
          className="hidden size-3.5 text-ink-secondary min-[400px]:block"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M6 3.5 10.5 8 6 12.5" />
        </svg>
      </span>
    );
  }
  return <QuickAdd product={product} className={className} />;
}
