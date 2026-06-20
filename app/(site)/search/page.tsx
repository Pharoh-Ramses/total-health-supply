import type { Metadata } from "next";
import Link from "next/link";

import { ProductCard } from "@/components/product-card";
import { ProductSearch } from "@/components/product-search";
import { searchProductsQuery } from "@/lib/sanity/queries";
import type { SearchResult } from "@/lib/sanity/types";
import { client } from "@/sanity/lib/client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search",
  description: "Search medical supplies by product name or SKU.",
};

type PageProps = {
  searchParams: Promise<{ q?: string }>;
};

export default async function SearchPage({ searchParams }: PageProps) {
  const { q } = await searchParams;
  const query = q?.trim() ?? "";

  let results: SearchResult[] = [];

  if (query.length >= 2) {
    results = await client.fetch<SearchResult[]>(searchProductsQuery, {
      term: `${query}*`,
      exactSku: query.toUpperCase(),
      limit: 48,
    });
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10">
      <header className="mb-8">
        <h1 className="font-display text-3xl font-semibold text-ink">Search</h1>
        <div className="mt-6 max-w-xl">
          <ProductSearch variant="hero" autoFocus />
        </div>
      </header>

      {query.length < 2 ? (
        <p className="text-ink-secondary">
          Enter at least 2 characters to search by product name or SKU.
        </p>
      ) : (
        <>
          <p className="mb-6 font-display text-sm text-ink-secondary">
            {results.length} result{results.length === 1 ? "" : "s"} for{" "}
            <span className="font-medium text-ink">&ldquo;{query}&rdquo;</span>
          </p>

          {results.length > 0 ? (
            <div className="divide-y divide-border">
              {results.map((product, index) => (
                <ProductCard
                  key={product._id}
                  product={product}
                  layout="row"
                  priority={index < 6}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-surface px-6 py-12 text-center">
              <p className="font-display text-lg font-medium text-ink">
                No products matched your search
              </p>
              <p className="mt-2 text-sm text-ink-secondary">
                Try a different SKU or product name, or{" "}
                <Link href="/products" className="text-primary hover:underline">
                  browse the full catalog
                </Link>
                .
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
