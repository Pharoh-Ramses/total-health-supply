"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ProductImage } from "@/components/product-card";
import { AddProductsSearch } from "@/components/saved-products/add-products-search";
import { useSavedProducts } from "@/components/saved-products/saved-products-provider";
import { Button } from "@/components/ui/button";
import type { ProductListItem } from "@/lib/catalog/types";

type SavedItem = Pick<
  ProductListItem,
  "_id" | "slug" | "title" | "sku" | "imageUrl" | "imageAlt"
>;

/** A member's saved products with remove controls, and a search that saves more. */
export function SavedProductsEditor({ products }: { products: SavedItem[] }) {
  const router = useRouter();
  const [failure, setFailure] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const { ready, isSaved, toggle } = useSavedProducts();
  const shown = products.filter((product) => !ready || isSaved(product._id));

  async function remove(product: SavedItem) {
    setRemoving(product._id);
    setFailure(false);
    try {
      if (await toggle(product)) router.refresh();
      else setFailure(true);
    } finally {
      setRemoving(null);
    }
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
                  sku={product.sku}
                  src={product.imageUrl}
                  alt={product.imageAlt || product.title}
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
                  disabled={!ready || removing !== null}
                  onClick={() => void remove(product)}
                  aria-label={`Remove ${product.title}`}
                >
                  {removing === product._id ? "Removing…" : "Remove"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {failure ? (
        <p role="alert" className="text-sm text-danger">
          Could not remove this product. Try again.
        </p>
      ) : null}
      <AddProductsSearch onSaved={() => router.refresh()} />
    </div>
  );
}
