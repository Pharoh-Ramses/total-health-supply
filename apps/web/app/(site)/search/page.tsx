import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { CatalogProductResults } from "@/components/catalog/catalog-product-results";
import { ProductSearch } from "@/components/product-search";
import { ZoneLink } from "@/components/zone-link";
import { searchProductsPage } from "@/lib/catalog/queries";
import type { SearchResult } from "@/lib/catalog/types";
import { shopFrame } from "@/lib/shop-frame";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Search medical supplies",
  description: "Search medical supplies by product name or SKU.",
  path: "/search",
  noIndex: true,
});

type PageProps = {
  searchParams: Promise<{ q?: string | string[]; cursor?: string | string[] }>;
};

export default async function SearchPage({ searchParams }: PageProps) {
  const { q, cursor: rawCursor } = await searchParams;
  const query = (Array.isArray(q) ? q[0] : q)?.trim() ?? "";
  const cursor = typeof rawCursor === "string" && rawCursor ? rawCursor : null;
  const quoteHref = `/request-a-quote?${new URLSearchParams({ product: query })}`;

  let results: SearchResult[] = [];

  let nextCursor: string | null = null;
  let exactHref: string | null = null;
  let unavailable = false;
  if (query.length >= 2) {
    try {
      const page = await searchProductsPage(query, cursor);
      exactHref = page.exactHref;
      results = page.products;
      nextCursor = page.isDone ? null : page.continueCursor;
    } catch {
      unavailable = true;
    }
  }
  if (exactHref) redirect(exactHref);

  return (
    <div className={cn(shopFrame, "py-10 lg:py-12")}>
      <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Search" }]} />

      <PageHeader
        eyebrow="Catalog search"
        title="Search"
        description="Look up medical supplies by product name or SKU. Enter at least two characters."
      >
        <ProductSearch key={query} variant="hero" initialQuery={query} autoFocus={!query} />
      </PageHeader>

      <div className="mt-8">
        {unavailable ? (
          <p role="alert" className="text-ink-secondary">
            Search is temporarily unavailable. Please try again shortly, or{" "}
            <ZoneLink href={quoteHref} className="text-primary underline">
              request a quote
            </ZoneLink>
            .
          </p>
        ) : query.length < 2 ? (
          <p className="text-ink-secondary">
            Start typing a product name or SKU to see matching items from the
            catalog.
          </p>
        ) : (
          <>
            <p className="mb-6 font-display text-sm text-ink-secondary">
              {results.length} match{results.length === 1 ? "" : "es"} on this
              page for{" "}
              <span className="font-medium text-ink">
                &ldquo;{query}&rdquo;
              </span>
            </p>

            {results.length > 0 ? (
              <CatalogProductResults products={results} view="grid" />
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-surface/60 px-6 py-12 text-center">
                <p className="font-display text-lg font-medium text-ink">
                  No products matched your search
                </p>
                <p className="mt-2 text-sm text-ink-secondary">
                  Check the product name or SKU,{" "}
                  <Link
                    href="/products"
                    className="text-primary hover:underline"
                  >
                    browse the full catalog
                  </Link>
                  , or{" "}
                  <ZoneLink href={quoteHref} className="text-primary hover:underline">
                    request a quote
                  </ZoneLink>.
                </p>
              </div>
            )}
            <nav
              aria-label="Search results pages"
              className="mt-6 flex flex-wrap gap-4"
            >
              {cursor && (
                <Link
                  className="text-primary underline"
                  href={`/search?${new URLSearchParams({ q: query })}`}
                >
                  Back to first results
                </Link>
              )}
              {nextCursor && (
                <Link
                  className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-bg"
                  href={`/search?${new URLSearchParams({ q: query, cursor: nextCursor })}`}
                >
                  Next results
                </Link>
              )}
            </nav>
          </>
        )}
      </div>
    </div>
  );
}
