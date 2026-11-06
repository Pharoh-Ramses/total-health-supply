"use client";

import { useMemo, useState } from "react";

import { AppAnchor } from "@/components/app-anchor";
import { PublicHighlightCard } from "@/components/public-highlight-card";
import { ShopSearchForm } from "@/components/shop-search-form";
import { Button } from "@/components/ui/button";
import type { SolutionProductCollection } from "@/lib/content/practice-solution-types";
import type { PublicHighlight } from "@/lib/highlights";
import { productSectionState } from "@/lib/product-section";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 12;

type SolutionProductsProps = {
  headline: string;
  collections: SolutionProductCollection[];
  products: readonly PublicHighlight[];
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
    const categorySlug = collection.categorySlug;
    if (!categorySlug) return products;

    return products.filter((product) =>
      product.categorySlugs.includes(categorySlug),
    );
  }, [activeKey, collections, products]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const pageProducts = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [currentPage, filteredProducts]);

  const chips =
    collections.length > 0
      ? [{ _key: "all", title: "All" }, ...collections]
      : [];

  const rangeStart =
    filteredProducts.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(currentPage * PAGE_SIZE, filteredProducts.length);
  const sectionState = productSectionState(products, collections);

  if (sectionState.mode === "shop-cta") {
    return (
      <section className="border-t border-border bg-surface/30">
        <div className="mx-auto w-full max-w-7xl px-6 py-16">
          <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
            {headline}
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
            Browse supplies for this setting in the shop.
          </p>
          <AppAnchor
            href={sectionState.href}
            className="mt-6 inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
          >
            {sectionState.label}
          </AppAnchor>
        </div>
      </section>
    );
  }

  return (
    <section className="border-t border-border bg-surface/30">
      <div className="mx-auto w-full max-w-7xl px-6 py-16">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
              {headline}
            </h2>
            <p className="mt-2 text-sm text-ink-secondary">
              Search the shop by product name or SKU.
            </p>
          </div>
          <div className="w-full max-w-md">
            <ShopSearchForm variant="header" />
          </div>
        </div>

        {chips.length > 0 && (
          <div className="mt-8 flex flex-wrap gap-2">
            {chips.map((chip) => (
              <button
                key={chip._key}
                type="button"
                onClick={() => {
                  setActiveKey(chip._key);
                  setPage(1);
                }}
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
                <li key={product.id}>
                  <PublicHighlightCard
                    item={product}
                    priority={currentPage === 1 && index < 4}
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
                  ? ` · Page ${currentPage} of ${totalPages.toLocaleString()}`
                  : null}
              </p>

              {totalPages > 1 ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(Math.max(1, currentPage - 1))}
                  >
                    Previous
                  </Button>
                  <ul className="flex items-center gap-1">
                    {pageNumbers(currentPage, totalPages).map((item, index) =>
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
                              item === currentPage
                                ? "border-primary bg-primary text-bg"
                                : "border-border bg-bg text-ink hover:bg-surface",
                            )}
                            aria-current={item === currentPage ? "page" : undefined}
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
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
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
              No supplies in this collection
            </p>
            <AppAnchor
              href="/products"
              className="mt-4 inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
            >
              Shop supplies
            </AppAnchor>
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
