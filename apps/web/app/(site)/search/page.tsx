import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { ProductCard } from "@/components/product-card";
import { ProductSearch } from "@/components/product-search";
import { searchProducts } from "@/lib/catalog/queries";
import type { SearchResult } from "@/lib/catalog/types";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Search medical supplies",
  description: "Search medical supplies by product name or SKU.",
  path: "/search",
  noIndex: true,
});

type PageProps = {
  searchParams: Promise<{ q?: string }>;
};

export default async function SearchPage({ searchParams }: PageProps) {
  const { q } = await searchParams;
  const query = q?.trim() ?? "";

  let results: SearchResult[] = [];

  if (query.length >= 2) {
    results = await searchProducts(query, 48);
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:py-12">
      <Breadcrumbs
        items={[
          { name: "Home", href: "/" },
          { name: "Search" },
        ]}
      />

      <PageHeader
        eyebrow="Catalog search"
        title="Search"
        description="Look up medical supplies by product name or SKU. Enter at least two characters."
      >
        <ProductSearch variant="hero" autoFocus />
      </PageHeader>

      <div className="mt-8">
        {query.length < 2 ? (
          <p className="text-ink-secondary">
            Start typing a product name or SKU to see matching items from the catalog.
          </p>
        ) : (
          <>
            <p className="mb-6 font-display text-sm text-ink-secondary">
              {results.length} result{results.length === 1 ? "" : "s"} for{" "}
              <span className="font-medium text-ink">&ldquo;{query}&rdquo;</span>
            </p>

            {results.length > 0 ? (
              <div className="divide-y divide-border rounded-xl border border-border bg-bg px-4 sm:px-5">
                {results.map((product, index) => (
                  <ProductCard
                    key={product._id}
                    product={product}
                    layout="row"
                    priority={index < 6}
                    titleAs="h2"
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-surface/60 px-6 py-12 text-center">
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
    </div>
  );
}
