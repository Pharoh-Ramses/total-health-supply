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
        className="group grid grid-cols-[56px_minmax(0,1fr)] items-center gap-x-4 gap-y-1.5 py-3.5 transition-colors hover:bg-surface/60 sm:grid-cols-[72px_minmax(0,1fr)_minmax(7rem,auto)] sm:gap-x-6"
      >
        <ProductImage
          src={product.imageUrl}
          alt={product.imageAlt ?? product.title}
          size={72}
          priority={priority}
          className="row-span-2 sm:row-span-1"
        />
        <div className="min-w-0">
          <TitleTag className="font-display text-sm font-semibold leading-snug text-ink group-hover:text-primary sm:text-[0.9375rem]">
            {product.title}
          </TitleTag>
          <ProductMeta product={product} className="mt-1" />
        </div>
        <ProductPrice product={product} className="sm:text-right" />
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
        <ProductMeta product={product} />
        <ProductPrice product={product} className="mt-auto pt-1" />
      </div>
    </Link>
  );
}

function ProductMeta({
  product,
  className = "",
}: {
  product: ProductListItem;
  className?: string;
}) {
  const facts = [
    product.sku && !isVariableProduct(product) ? `SKU ${product.sku}` : null,
    product.packaging ?? null,
  ].filter((fact): fact is string => fact != null);

  return (
    <div className={["space-y-1", className].join(" ")}>
      {facts.length > 0 && (
        <p className="font-display text-xs leading-relaxed text-muted">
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
}: {
  product: ProductListItem;
  className?: string;
}) {
  return (
    <p
      className={[
        "col-start-2 font-display tabular-nums sm:col-start-auto",
        className,
      ].join(" ")}
    >
      <span className="font-semibold text-ink">{formatListPrice(product)}</span>
      {product.onSale && product.regularPrice != null && (
        <span className="ml-2 text-xs text-muted line-through">
          {formatPrice(product.regularPrice)}
        </span>
      )}
    </p>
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
            : "size-14 shrink-0 rounded-md sm:size-[72px]",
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
        "size-14 shrink-0 rounded-md bg-surface object-contain p-1 sm:size-[72px]",
        className,
      ].join(" ")}
    />
  );
}
