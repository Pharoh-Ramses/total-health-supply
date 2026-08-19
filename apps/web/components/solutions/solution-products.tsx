"use client";

import { useEffect, useMemo, useState } from "react";

import { ProductCommerceCard } from "@/components/product-commerce-card";
import { ProductSearch } from "@/components/product-search";
import { Button } from "@/components/ui/button";
import type { SolutionProductCollection } from "@/lib/payload/practice-solution-types";
import type { SolutionProductListItem } from "@/lib/payload/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 12;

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
  const [page, setPage] = useState(1);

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

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));

  useEffect(() => {
    setPage(1);
  }, [activeKey]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageProducts = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, page]);

  const chips =
    collections.length > 0
      ? [{ _key: "all", title: "All" }, ...collections]
      : [];

  const rangeStart =
    filteredProducts.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, filteredProducts.length);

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
          <>
            <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {pageProducts.map((product, index) => (
                <li key={product._id}>
                  <ProductCommerceCard
                    product={product}
                    priority={page === 1 && index < 4}
                  />
                </li>
              ))}
            </ul>

            <nav
              className="mt-10 flex flex-col items-center gap-4 sm:flex-row sm:justify-between"
              aria-label="Product pagination"
            >
              <p className="font-display text-sm text-muted">
                Showing {rangeStart}–{rangeEnd} of{" "}
                {filteredProducts.length.toLocaleString()}
                {totalPages > 1
                  ? ` · Page ${page} of ${totalPages.toLocaleString()}`
                  : null}
              </p>

              {totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <ul className="flex items-center gap-1">
                    {pageNumbers(page, totalPages).map((item, index) =>
                      item === "ellipsis" ? (
                        <li
                          key={`ellipsis-${index}`}
                          className="px-2 font-display text-sm text-muted"
                          aria-hidden
                        >
                          …
                        </li>
                      ) : (
                        <li key={item}>
                          <button
                            type="button"
                            onClick={() => setPage(item)}
                            className={cn(
                              "inline-flex min-h-9 min-w-9 items-center justify-center rounded-md border px-3 font-display text-sm font-medium transition-colors",
                              item === page
                                ? "border-primary bg-primary text-bg"
                                : "border-border bg-bg text-ink hover:bg-surface",
                            )}
                            aria-current={item === page ? "page" : undefined}
                            aria-label={`Page ${item}`}
                          >
                            {item}
                          </button>
                        </li>
                      ),
                    )}
                  </ul>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() =>
                      setPage((current) => Math.min(totalPages, current + 1))
                    }
                  >
                    Next
                  </Button>
                </div>
              ) : null}
            </nav>
          </>
        ) : (
          <div className="mt-10 rounded-lg border border-border bg-bg px-6 py-12 text-center">
            <p className="font-display text-lg font-medium text-ink">
              Products coming soon
            </p>
            <p className="mt-2 text-sm text-ink-secondary">
              Link categories or featured products to this solution page in
              Payload CMS to populate this section.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

const PAGE_WINDOW = 2;

function pageNumbers(
  current: number,
  total: number,
): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }

  const pages = new Set<number>([1, total, current]);
  for (let offset = 1; offset <= PAGE_WINDOW; offset += 1) {
    if (current - offset > 1) pages.add(current - offset);
    if (current + offset < total) pages.add(current + offset);
  }

  const sorted = [...pages].sort((a, b) => a - b);
  const result: Array<number | "ellipsis"> = [];

  for (let index = 0; index < sorted.length; index += 1) {
    const value = sorted[index];
    const previous = sorted[index - 1];
    if (previous != null && value - previous > 1) {
      result.push("ellipsis");
    }
    result.push(value);
  }

  return result;
}
