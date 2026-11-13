"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";

import { ProductImage } from "@/components/product-card";
import { SaveButton } from "@/components/saved-products/save-button";
import { useSavedProducts } from "@/components/saved-products/saved-products-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ProductListItem } from "@/lib/catalog/types";

type SavedItem = Pick<
  ProductListItem,
  "_id" | "slug" | "title" | "sku" | "imageUrl" | "imageAlt"
>;

/** A member's saved products with remove controls, and a search that saves more. */
export function SavedProductsEditor({ products }: { products: SavedItem[] }) {
  const router = useRouter();
  const { ready, isSaved, toggle } = useSavedProducts();
  const shown = products.filter((product) => !ready || isSaved(product._id));

  async function remove(product: SavedItem) {
    await toggle(product);
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="saved-heading">
        <h2
          id="saved-heading"
          className="font-display text-base font-semibold text-ink"
        >
          {shown.length} saved {shown.length === 1 ? "product" : "products"}
        </h2>
        {shown.length === 0 ? (
          <p className="mt-3 rounded-md border border-dashed border-border px-4 py-6 text-center font-display text-sm text-ink-secondary">
            Nothing saved yet. Search below for the products your practice buys.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
            {shown.map((product) => (
              <li
                key={product._id}
                className="flex items-center gap-4 px-4 py-3"
              >
                <ProductImage
                  src={product.imageUrl}
                  alt={product.imageAlt ?? product.title}
                  size={56}
                />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/products/${product.slug}`}
                    className="line-clamp-2 font-display text-sm font-semibold text-ink hover:text-primary"
                  >
                    {product.title}
                  </Link>
                  {product.sku ? (
                    <p className="mt-0.5 font-display text-xs text-muted">
                      SKU {product.sku}
                    </p>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!ready}
                  onClick={() => void remove(product)}
                  aria-label={`Remove ${product.title}`}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AddBySearch onSaved={() => router.refresh()} />
    </div>
  );
}

function AddBySearch({ onSaved }: { onSaved: () => void }) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductListItem[]>([]);
  const [searched, setSearched] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(term)}&limit=6`,
          {
            signal: controller.signal,
          },
        );
        if (!response.ok) throw new Error("Search unavailable");
        const data = (await response.json()) as { results: ProductListItem[] };
        setFailed(false);
        setResults(data.results);
        setSearched(term);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const visible = query.trim().length >= 2 ? results : [];

  return (
    <section aria-labelledby={`${inputId}-heading`}>
      <h2
        id={`${inputId}-heading`}
        className="font-display text-base font-semibold text-ink"
      >
        Add products
      </h2>
      <label htmlFor={inputId} className="sr-only">
        Search products by name or SKU
      </label>
      <Input
        id={inputId}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by product name or SKU"
        autoComplete="off"
        className="mt-3"
      />
      {failed && (
        <p role="alert" className="mt-3 text-sm text-danger">
          Search is unavailable. Please try another search shortly.
        </p>
      )}
      {visible.length > 0 ? (
        <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
          {visible.map((product) => (
            <li key={product._id} className="flex items-center gap-4 px-4 py-3">
              <ProductImage
                src={product.imageUrl}
                alt={product.imageAlt ?? product.title}
                size={56}
              />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 font-display text-sm font-semibold text-ink">
                  {product.title}
                </p>
                {product.sku ? (
                  <p className="mt-0.5 font-display text-xs text-muted">
                    SKU {product.sku}
                  </p>
                ) : null}
              </div>
              <SaveButton
                product={product}
                variant="labeled"
                onToggled={onSaved}
              />
            </li>
          ))}
        </ul>
      ) : query.trim().length >= 2 && searched === query.trim() ? (
        <p className="mt-3 font-display text-sm text-muted">
          No products match “{searched}”.
        </p>
      ) : null}
    </section>
  );
}
