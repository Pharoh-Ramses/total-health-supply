import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Cart",
};

export default function CartPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-16 text-center">
      <h1 className="font-display text-3xl font-semibold text-ink">Your cart</h1>
      <p className="mt-4 text-pretty text-ink-secondary">
        Cart checkout is coming soon. Browse the catalog or search by SKU to
        find products in the meantime.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          href="/products"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Browse catalog
        </Link>
        <Link
          href="/search"
          className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-surface px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface-raised"
        >
          Search products
        </Link>
      </div>
    </div>
  );
}
