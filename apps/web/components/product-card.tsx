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

  const title = (
    <TitleTag
      className={[
        "font-display font-semibold leading-snug text-ink",
        layout === "row"
          ? "text-[0.9375rem] sm:text-base"
          : "line-clamp-3 text-sm sm:text-[0.9375rem]",
      ].join(" ")}
    >
      <Link
        href={href}
        className="after:absolute after:inset-0 group-hover:text-primary"
      >
        {product.title}
      </Link>
    </TitleTag>
  );

  if (layout === "row") {
    return (
      <article className="group relative grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 py-4 transition-colors hover:bg-surface/60 sm:grid-cols-[7rem_minmax(0,36rem)_minmax(2rem,1fr)_auto_auto] sm:gap-x-6 sm:py-5">
        <ProductImage
          src={product.imageUrl}
          alt={product.imageAlt ?? product.title}
          size={112}
          priority={priority}
          frameClassName="size-20 shrink-0 rounded-lg bg-surface object-contain p-2 sm:size-28"
          className="row-span-2 self-start sm:row-span-1 sm:self-center"
        />
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0">
            {title}
            <ProductMeta product={product} className="mt-1" />
          </div>
          <SaveButton product={product} variant="icon" className="relative -my-1.5" />
        </div>
        <div className="hidden sm:block" aria-hidden="true" />
        <div className="col-start-2 flex items-center justify-between gap-3 sm:contents">
          <ProductPrice product={product} className="text-base sm:text-right" />
          <PurchaseAction product={product} href={href} />
        </div>
      </article>
    );
  }

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-border bg-bg transition-[border-color,box-shadow,transform] duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--shadow-dropdown)] motion-reduce:transform-none">
      <div className="relative aspect-square bg-surface">
        <ProductImage
          src={product.imageUrl}
          alt={product.imageAlt ?? product.title}
          size={400}
          fill
          priority={priority}
          className="object-contain p-4 sm:p-6"
        />
        <SaveButton product={product} variant="icon" className="absolute right-3 top-3" />
        {product.onSale && (
          <span className="absolute left-3 top-3 rounded-sm bg-danger px-2 py-0.5 font-display text-xs font-medium text-bg">
            Sale
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4 sm:gap-3 sm:p-5">
        {title}
        <ProductMeta product={product} />
        <div className="mt-auto flex flex-col items-start gap-3 pt-2">
          <ProductPrice product={product} className="text-base sm:text-lg" />
          <PurchaseAction product={product} href={href} />
        </div>
      </div>
    </article>
  );
}

function PurchaseAction({
  product,
  href,
}: {
  product: ProductListItem;
  href: string;
}) {
  if (isVariableProduct(product)) {
    return (
      <Link
        href={href}
        className="relative z-10 inline-flex h-9 items-center rounded-md border border-border px-3.5 font-display text-sm font-medium text-ink transition-colors hover:border-border-strong hover:bg-surface"
      >
        Choose options
      </Link>
    );
  }
  return <QuickAdd product={product} />;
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
    <p className={["font-display tabular-nums", className].join(" ")}>
      <span className="font-semibold text-ink">{formatListPrice(product)}</span>
      {product.onSale && product.regularPrice != null && (
        <span className="ml-2 text-xs text-muted line-through">
          {formatPrice(product.regularPrice)}
        </span>
      )}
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
  /** Replaces the default thumbnail frame. Ignored when `fill` is set. */
  frameClassName?: string;
  className?: string;
}) {
  const frame =
    frameClassName ??
    "size-14 shrink-0 rounded-md bg-surface object-contain p-1 sm:size-[72px]";

  if (!src) {
    return (
      <div
        className={[
          "flex items-center justify-center bg-surface text-border-strong",
          fill ? "absolute inset-0" : frame,
          className,
        ].join(" ")}
        aria-hidden
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
          className={fill ? "size-16" : "size-8"}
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
        sizes="(max-width: 640px) 92vw, 320px"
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
      className={[frame, className].join(" ")}
    />
  );
}
