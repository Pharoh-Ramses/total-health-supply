import type { Metadata } from "next";

import { ProductCard } from "@/components/product-card";
import {
  productsCountQuery,
  productsPageQuery,
} from "@/lib/sanity/queries";
import type { ProductListItem } from "@/lib/sanity/types";
import { client } from "@/sanity/lib/client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Product catalog",
  description: "Browse the full Total Health Supply medical product catalog.",
};

const PAGE_SIZE = 48;

type PageProps = {
  searchParams: Promise<{ page?: string }>;
};

export default async function ProductsPage({ searchParams }: PageProps) {
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? 1) || 1);
  const start = (page - 1) * PAGE_SIZE;
  const end = start + PAGE_SIZE;

  const [products, total] = await Promise.all([
    client.fetch<ProductListItem[]>(productsPageQuery, { start, end }),
    client.fetch<number>(productsCountQuery),
  ]);

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10">
      <header className="mb-8 border-b border-border pb-6">
        <h1 className="font-display text-3xl font-semibold text-ink">
          Product catalog
        </h1>
        <p className="mt-2 text-ink-secondary">
          {total.toLocaleString()} products · Page {page} of {totalPages}
        </p>
      </header>

      <div className="divide-y divide-border">
        {products.map((product, index) => (
          <ProductCard
            key={product._id}
            product={product}
            layout="row"
            priority={index < 6}
          />
        ))}
      </div>

      {products.length === 0 && (
        <p className="py-16 text-center text-ink-secondary">
          No products found. Import may still be in progress.
        </p>
      )}

      {totalPages > 1 && (
        <nav
          className="mt-10 flex items-center justify-center gap-2"
          aria-label="Pagination"
        >
          {page > 1 && (
            <PaginationLink page={page - 1} label="Previous" />
          )}
          <span className="px-3 font-display text-sm text-muted">
            {page} / {totalPages}
          </span>
          {page < totalPages && (
            <PaginationLink page={page + 1} label="Next" />
          )}
        </nav>
      )}
    </div>
  );
}

function PaginationLink({ page, label }: { page: number; label: string }) {
  return (
    <a
      href={`/products?page=${page}`}
      className="rounded-md border border-border px-4 py-2 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
    >
      {label}
    </a>
  );
}
