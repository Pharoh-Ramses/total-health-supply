import Image from "next/image";
import Link from "next/link";

import { QuickAdd } from "@/components/cart/quick-add";
import { ProductVariantHint } from "@/components/product-variant-hint";
import { SaveButton } from "@/components/saved-products/save-button";
import { StockBadge } from "@/components/ui/badge";
import {
  formatListPrice,
  isVariableProduct,
} from "@/lib/catalog/product-variants";
import { cn, formatPrice } from "@/lib/utils";
import type { ProductListItem } from "@/lib/catalog/types";

type ProductCardProps = {
  product: ProductListItem;
  layout?: "grid" | "row";
  priority?: boolean;
  titleAs?: "h2" | "h3" | "p";
};

const cardFocus =
  "has-[[data-card-link]:focus-visible]:ring-2 has-[[data-card-link]:focus-visible]:ring-primary has-[[data-card-link]:focus-visible]:ring-offset-2 has-[[data-card-link]:focus-visible]:ring-offset-bg";

export function ProductCard({
  product,
  layout = "grid",
  priority = false,
  titleAs = "h3",
}: ProductCardProps) {
  const href = `/products/${product.slug}`;
  const TitleTag = titleAs;

  const title = (
    <TitleTag
      className={cn(
        "font-display font-semibold leading-snug text-ink",
        layout === "row"
          ? "line-clamp-2 text-[0.9375rem]"
          : "line-clamp-3 text-sm sm:text-[0.9375rem]",
      )}
    >
      <Link
        href={href}
        data-card-link
        className="after:absolute after:inset-0 after:z-0 focus-visible:outline-none group-hover:text-primary"
      >
        {product.title}
      </Link>
    </TitleTag>
  );

  if (layout === "row") {
    return (
      <article
        className={cn(
          "group relative grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-md px-1 py-3 transition-colors hover:bg-surface/60 sm:grid-cols-[5rem_minmax(0,1fr)_minmax(6.5rem,auto)_auto_auto] sm:gap-x-5 sm:px-2",
          cardFocus,
        )}
      >
        <ProductImage
          src={product.imageUrl}
          alt=""
          size={80}
          priority={priority}
          frameClassName="size-16 shrink-0 rounded-md p-1.5 sm:size-20"
          className="row-span-2 self-start sm:row-span-1 sm:self-center"
        />
        <div className="min-w-0">
          {title}
          <ProductMeta product={product} className="mt-1" />
        </div>
        <div className="col-span-2 col-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:contents">
          <ProductPrice product={product} className="min-w-0 text-base sm:col-start-3 sm:row-start-1 sm:text-right" />
          <PurchaseAction
            product={product}
            className="ml-auto w-[8.5rem] shrink-0 sm:col-start-4 sm:row-start-1 sm:ml-0 sm:w-[10.5rem]"
          />
        </div>
        <SaveButton
          product={product}
          variant="icon"
          className="relative col-start-3 row-start-1 self-start sm:col-start-5 sm:self-center"
        />
      </article>
    );
  }

  return (
    <article
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-bg transition-[border-color,box-shadow] duration-[var(--duration-normal)] hover:border-border-strong hover:shadow-[var(--shadow-dropdown)]",
        cardFocus,
      )}
    >
      <div className="relative isolate aspect-square bg-image-plate">
        <ProductImage
          src={product.imageUrl}
          alt=""
          size={400}
          fill
          priority={priority}
          className="object-contain p-3 sm:p-5"
        />
        {product.onSale && (
          <span className="absolute left-2 top-2 rounded-sm bg-danger px-2 py-0.5 font-display text-xs font-medium text-bg sm:left-3 sm:top-3">
            Sale
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3 sm:gap-2 sm:p-4">
        {title}
        <ProductMeta product={product} />
        <div className="mt-auto flex flex-col gap-2.5 pt-2">
          <ProductPrice product={product} className="text-base sm:text-lg" inlineUnit />
          <PurchaseAction product={product} className="w-full" />
        </div>
      </div>
      <SaveButton
        product={product}
        variant="icon"
        className="absolute right-2 top-2 sm:right-3 sm:top-3"
      />
    </article>
  );
}

function PurchaseAction({
  product,
  className,
}: {
  product: ProductListItem;
  className?: string;
}) {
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

function ProductMeta({
  product,
  className = "",
}: {
  product: ProductListItem;
  className?: string;
}) {
  const variable = isVariableProduct(product);
  const facts = [
    product.sku && !variable ? `SKU ${product.sku}` : null,
    product.sellingUnit && /\d/.test(product.sellingUnit)
      ? null
      : (product.packaging ?? null),
  ].filter((fact): fact is string => fact != null);

  return (
    <div className={cn("space-y-1", className)}>
      {facts.length > 0 && (
        <p className="line-clamp-2 break-words font-display text-xs leading-relaxed text-muted">
          {facts.join(" · ")}
        </p>
      )}
      <ProductVariantHint product={product} />
      {product.stockStatus !== "instock" && (
        <StockBadge status={product.stockStatus} />
      )}
    </div>
  );
}

function ProductPrice({
  product,
  className = "",
  inlineUnit = false,
}: {
  product: ProductListItem;
  className?: string;
  inlineUnit?: boolean;
}) {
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

export function ProductImage({
  src,
  alt,
  size,
  fill,
  priority,
  frameClassName,
  className = "",
}: {
  src: string | null;
  alt: string;
  size: number;
  fill?: boolean;
  priority?: boolean;
  frameClassName?: string;
  className?: string;
}) {
  const frame =
    frameClassName ?? "size-14 shrink-0 rounded-md p-1 sm:size-[72px]";

  if (!src) {
    return (
      <div
        className={cn(
          "flex items-center justify-center bg-image-plate text-[oklch(0.78_0.012_230)]",
          fill ? "absolute inset-0" : frame,
          className,
        )}
        aria-hidden
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
          className={fill ? "size-12 sm:size-14" : "size-7"}
        >
          <path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" />
          <path d="m4 7 8 4 8-4M12 11v10" />
        </svg>
      </div>
    );
  }

  if (fill) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes="(max-width: 640px) 46vw, 280px"
        priority={priority}
        className={cn("mix-blend-multiply", className)}
      />
    );
  }

  return (
    <span
      className={cn(
        "relative isolate block overflow-hidden bg-image-plate",
        frame,
        className,
      )}
    >
      <Image
        src={src}
        alt={alt}
        width={size}
        height={size}
        sizes={`${size}px`}
        priority={priority}
        className="size-full object-contain mix-blend-multiply"
      />
    </span>
  );
}
