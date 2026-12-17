import { AppAnchor } from "@/components/app-anchor";

import { PublicHighlightCard } from "@/components/public-highlight-card";
import type { PublicHighlight } from "@/lib/highlights";

type BestSellersSectionProps = {
  products: readonly PublicHighlight[];
  productCount: number;
};

export function BestSellersSection({
  products,
  productCount,
}: BestSellersSectionProps) {
  if (products.length === 0) return null;

  return (
    <section
      className="border-t border-border bg-surface/40"
      aria-labelledby="best-sellers-heading"
    >
      <div className="mx-auto w-full max-w-7xl px-6 py-16">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="best-sellers-heading"
              className="font-display text-2xl font-semibold text-ink sm:text-3xl"
            >
              Featured supplies
            </h2>
            <p className="mt-2 max-w-2xl text-pretty text-ink-secondary">
              Selected catalog items. A listing is not a sales ranking or a
              promise of immediate dispatch.
              {productCount > 0 ? ` Browse ${productCount.toLocaleString("en-US")} SKUs in the shop.` : ""}
            </p>
          </div>
          <AppAnchor
            href="/products"
            className="font-display text-sm font-medium text-primary hover:underline"
          >
            View full catalog
          </AppAnchor>
        </div>

        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((product, index) => (
            <li key={product.id}>
              <PublicHighlightCard item={product} priority={index < 4} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
