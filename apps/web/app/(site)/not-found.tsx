import Link from "next/link";

import { ProductSearch } from "@/components/product-search";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:px-6 sm:py-24">
      <p className="font-display text-sm font-semibold tracking-tight text-primary">
        404
      </p>
      <h1 className="mt-3 font-display text-[clamp(1.75rem,3vw,2.5rem)] font-semibold tracking-[-0.03em] text-ink">
        This page is not in the catalog
      </h1>
      <p className="mt-3 max-w-md text-pretty font-display text-base text-ink-secondary">
        The link may be outdated, or the product is no longer listed. Search by
        product name or SKU to keep ordering.
      </p>
      <div className="mt-8 w-full max-w-lg text-left">
        <ProductSearch variant="hero" />
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/products"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Browse products
        </Link>
        <Link
          href="/categories"
          className="inline-flex h-11 items-center justify-center rounded-md border border-border-strong bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          Browse departments
        </Link>
      </div>
    </div>
  );
}
