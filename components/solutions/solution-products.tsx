"use client";

import { useMemo, useState } from "react";

import { ProductCommerceCard } from "@/components/product-commerce-card";
import { ProductSearch } from "@/components/product-search";
import type { SolutionProductCollection } from "@/lib/sanity/practice-solution-types";
import type { SolutionProductListItem } from "@/lib/sanity/types";
import { cn } from "@/lib/utils";

type SolutionProductsProps = {
  headline: string;
  collections: SolutionProductCollection[];
  products: SolutionProductListItem[];
};

export function SolutionProducts({
  headline,
  collections,
  products,
}: SolutionProductsProps) {
  const [activeKey, setActiveKey] = useState<string>("all");

  const filteredProducts = useMemo(() => {
    if (activeKey === "all") return products;

    const collection = collections.find(
      (item) => item._key === activeKey,
    );
    if (!collection) return products;

    if (collection.products.length > 0) return collection.products;
    if (!collection.categoryId) return products;

    return products.filter((product) =>
      product.categoryIds?.includes(collection.categoryId!),
    );
  }, [activeKey, collections, products]);

  const chips =
    collections.length > 0
      ? [{ _key: "all", title: "All" }, ...collections]
      : [];

  return (
    <section className="border-t border-border bg-surface/30">
      <div className="mx-auto w-full max-w-7xl px-6 py-16">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
              {headline}
            </h2>
            <p className="mt-2 text-sm text-ink-secondary">
              Search within this solution catalog or filter by collection.
            </p>
          </div>
          <div className="w-full max-w-md">
            <ProductSearch variant="header" />
          </div>
        </div>

        {chips.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-2">
            {chips.map((chip) => (
              <button
                key={chip._key}
                type="button"
                onClick={() => setActiveKey(chip._key)}
                className={cn(
                  "rounded-full border px-4 py-2 font-display text-sm font-medium transition-colors",
                  activeKey === chip._key
                    ? "border-primary bg-primary text-bg"
                    : "border-border bg-bg text-ink-secondary hover:border-border-strong hover:text-ink",
                )}
              >
                {chip.title}
              </button>
            ))}
          </div>
        )}

        {filteredProducts.length > 0 ? (
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredProducts.map((product, index) => (
              <li key={product._id}>
                <ProductCommerceCard product={product} priority={index < 4} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-10 rounded-lg border border-border bg-bg px-6 py-12 text-center">
            <p className="font-display text-lg font-medium text-ink">
              Products coming soon
            </p>
            <p className="mt-2 text-sm text-ink-secondary">
              Link categories or featured products to this solution page in
              Sanity Studio to populate this section.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
