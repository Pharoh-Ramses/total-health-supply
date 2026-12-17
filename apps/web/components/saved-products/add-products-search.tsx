"use client";

import { useEffect, useId, useState } from "react";
import { ProductImage } from "@/components/product-card";
import { SaveButton } from "@/components/saved-products/save-button";
import { Input } from "@/components/ui/input";
import type { SaveableProduct } from "@/lib/saved-products/browser-store";

function searchResults(value: unknown): SaveableProduct[] {
  if (
    !value ||
    typeof value !== "object" ||
    !("results" in value) ||
    !Array.isArray(value.results)
  )
    throw new Error("Search unavailable");
  return value.results.map((item: unknown) => {
    if (
      !item ||
      typeof item !== "object" ||
      !("_id" in item) ||
      typeof item._id !== "string" ||
      !("slug" in item) ||
      typeof item.slug !== "string" ||
      !("title" in item) ||
      typeof item.title !== "string" ||
      !("sku" in item) ||
      (item.sku !== null && typeof item.sku !== "string") ||
      !("imageUrl" in item) ||
      (item.imageUrl !== null && typeof item.imageUrl !== "string")
    )
      throw new Error("Search unavailable");
    return {
      _id: item._id,
      slug: item.slug,
      title: item.title,
      sku: item.sku,
      imageUrl: item.imageUrl,
    };
  });
}

export function AddProductsSearch({ onSaved }: { onSaved: () => void }) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{
    query: string;
    products: SaveableProduct[];
  } | null>(null);
  const [failedQuery, setFailedQuery] = useState<string | null>(null);
  const term = query.trim();

  useEffect(() => {
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(term)}&limit=6`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Search unavailable");
        const data: unknown = await response.json();
        const products = searchResults(data);
        if (!controller.signal.aborted) {
          setResult({ query: term, products });
          setFailedQuery(null);
        }
      } catch {
        if (!controller.signal.aborted) setFailedQuery(term);
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  const failed = failedQuery === term;
  const visible =
    !failed && result?.query === term && term.length >= 2
      ? result.products
      : [];
  const loading = term.length >= 2 && result?.query !== term && !failed;

  return (
    <section
      id="add-products"
      aria-labelledby={`${inputId}-heading`}
      className="scroll-mt-24"
    >
      <h2
        id={`${inputId}-heading`}
        className="text-base font-semibold text-ink"
      >
        Add products to your practice list
      </h2>
      <p className="mt-1 text-sm leading-6 text-ink-secondary">
        Search the catalog, save your supplies, then request pricing for your
        list.
      </p>
      <label
        htmlFor={inputId}
        className="mt-4 block text-xs font-medium text-ink-secondary"
      >
        Search products by name or SKU
      </label>
      <Input
        id={inputId}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Start typing a product name or SKU"
        autoComplete="off"
        className="mt-2 bg-bg"
      />
      {loading ? (
        <p role="status" className="mt-3 text-xs text-muted">
          Searching products…
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          Search is unavailable. Try another search shortly.
        </p>
      ) : null}
      {visible.length ? (
        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-bg">
          {visible.map((product) => (
            <li
              key={product._id}
              className="flex flex-wrap items-center gap-3 p-4"
            >
              <ProductImage
                sku={product.sku}
                src={product.imageUrl}
                alt={product.title}
                size={48}
              />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-semibold text-ink">
                  {product.title}
                </p>
                {product.sku ? (
                  <p className="mt-1 text-xs text-muted">SKU {product.sku}</p>
                ) : null}
              </div>
              <div className="max-w-40">
                <SaveButton
                  product={product}
                  variant="labeled"
                  onToggled={onSaved}
                  className="min-h-11"
                />
              </div>
            </li>
          ))}
        </ul>
      ) : result?.query === term && term.length >= 2 && !failed ? (
        <p role="status" className="mt-3 text-sm text-muted">
          No products match &quot;{term}&quot;.
        </p>
      ) : null}
    </section>
  );
}
