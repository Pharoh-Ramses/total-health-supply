import Image from "next/image";
import Link from "next/link";

import { ProductVariantHint } from "@/components/product-variant-hint";
import { StockBadge } from "@/components/ui/badge";
import {
  formatListPrice,
  isVariableProduct,
} from "@/lib/catalog/product-variants";
import { formatPrice } from "@/lib/utils";
import type { ProductListItem } from "@/lib/catalog/types";

type ProductCardProps = {
  product: ProductListItem;
  layout?: "grid" | "row";
  priority?: boolean;
  titleAs?: "h2" | "h3" | "p";
};

export function ProductCard({
  product,
  layout = "grid",
  priority = false,
  titleAs = "h3",
}: ProductCardProps) {
  const href = `/products/${product.slug}`;
  const TitleTag = titleAs;

  if (layout === "row") {
    return (
      <Link
        href={href}
        className="group grid grid-cols-[72px_1fr_auto] items-center gap-4 border-b border-border py-4 transition-colors hover:bg-surface/60 sm:grid-cols-[88px_1fr_auto_auto] sm:gap-6"
      >
        <ProductImage
          src={product.imageUrl}
          alt={product.imageAlt ?? product.title}
          size={88}
          priority={priority}
        />
        <div className="min-w-0">
          <TitleTag className="font-display text-sm font-semibold leading-snug text-ink group-hover:text-primary sm:text-base">
            {product.title}
          </TitleTag>
          {product.sku && !isVariableProduct(product) && (
            <p className="mt-0.5 font-display text-xs text-muted">
              SKU {product.sku}
            </p>
          )}
          <ProductVariantHint product={product} className="mt-0.5" />
        </div>
        <div className="hidden sm:block">
          <StockBadge status={product.stockStatus} />
        </div>
        <ProductPrice product={product} />
      </Link>
    );
  }

  return (
    <Link
      href={href}
      className="group flex flex-col overflow-hidden rounded-xl border border-border bg-bg transition-[border-color,box-shadow,transform] duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--shadow-dropdown)] motion-reduce:transform-none"
    >
      <div className="relative aspect-square bg-surface">
        <ProductImage
          src={product.imageUrl}
          alt={product.imageAlt ?? product.title}
          size={400}
          fill
          priority={priority}
          className="object-contain p-4"
        />
        {product.onSale && (
          <span className="absolute left-3 top-3 rounded-sm bg-danger px-2 py-0.5 font-display text-xs font-medium text-bg">
            Sale
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <TitleTag className="line-clamp-2 font-display text-sm font-semibold leading-snug text-ink group-hover:text-primary">
          {product.title}
        </TitleTag>
        {product.sku && !isVariableProduct(product) && (
          <p className="font-display text-xs text-muted">SKU {product.sku}</p>
        )}
        <ProductVariantHint product={product} />
        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <ProductPrice product={product} compact />
          <StockBadge status={product.stockStatus} />
        </div>
      </div>
    </Link>
  );
}

function ProductPrice({
  product,
  compact = false,
}: {
  product: ProductListItem;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "" : "text-right"}>
      <p
        className={[
          "font-display font-semibold text-ink",
          compact ? "text-sm" : "text-base",
        ].join(" ")}
      >
        {formatListPrice(product)}
      </p>
      <p className="mt-1 max-w-48 font-display text-xs text-muted">
        {product.packaging
          ? `Packaging: ${product.packaging}`
          : "Selling unit unconfirmed"}
      </p>
      {product.onSale && product.regularPrice != null && (
        <p className="font-display text-xs text-muted line-through">
          {formatPrice(product.regularPrice)}
        </p>
      )}
    </div>
  );
}

function ProductImage({
  src,
  alt,
  size,
  fill,
  priority,
  className = "",
}: {
  src: string | null;
  alt: string;
  size: number;
  fill?: boolean;
  priority?: boolean;
  className?: string;
}) {
  if (!src) {
    return (
      <div
        className={[
          "flex items-center justify-center bg-surface font-display text-xs text-muted",
          fill
            ? "absolute inset-0"
            : "size-[72px] shrink-0 rounded-md sm:size-[88px]",
          className,
        ].join(" ")}
        aria-hidden
      >
        No image
      </div>
    );
  }

  if (fill) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes="(max-width: 640px) 50vw, 280px"
        priority={priority}
        className={className}
      />
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      width={size}
      height={size}
      sizes={`${size}px`}
      priority={priority}
      className={[
        "size-[72px] shrink-0 rounded-md bg-surface object-contain p-1 sm:size-[88px]",
        className,
      ].join(" ")}
    />
  );
}
