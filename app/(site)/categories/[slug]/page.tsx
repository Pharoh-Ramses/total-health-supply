import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProductCard } from "@/components/product-card";
import {
  categoryBySlugQuery,
  categoryProductCountQuery,
  productsByCategoryQuery,
} from "@/lib/sanity/queries";
import type { ProductListItem } from "@/lib/sanity/types";
import { client } from "@/sanity/lib/client";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 48;

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = await client.fetch<{ title: string } | null>(
    categoryBySlugQuery,
    { slug },
  );
  return {
    title: category?.title ?? "Category",
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? 1) || 1);
  const start = (page - 1) * PAGE_SIZE;
  const end = start + PAGE_SIZE;

  const category = await client.fetch<{
    _id: string;
    title: string;
    slug: string;
    description: string | null;
  } | null>(categoryBySlugQuery, { slug });

  if (!category) notFound();

  const [products, total] = await Promise.all([
    client.fetch<ProductListItem[]>(productsByCategoryQuery, {
      categoryId: category._id,
      start,
      end,
    }),
    client.fetch<number>(categoryProductCountQuery, {
      categoryId: category._id,
    }),
  ]);

  const totalPages = Math.ceil(total / PAGE_SIZE);

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10">
      <header className="mb-8 border-b border-border pb-6">
        <h1 className="font-display text-3xl font-semibold text-ink">
          {category.title}
        </h1>
        {category.description && (
          <p className="mt-2 max-w-2xl text-pretty text-ink-secondary">
            {category.description}
          </p>
        )}
        <p className="mt-3 font-display text-sm text-muted">
          {total.toLocaleString()} products
          {totalPages > 1 && ` · Page ${page} of ${totalPages}`}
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
          No products in this category yet.
        </p>
      )}

      {totalPages > 1 && (
        <nav
          className="mt-10 flex items-center justify-center gap-2"
          aria-label="Pagination"
        >
          {page > 1 && (
            <a
              href={`/categories/${slug}?page=${page - 1}`}
              className="rounded-md border border-border px-4 py-2 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Previous
            </a>
          )}
          <span className="px-3 font-display text-sm text-muted">
            {page} / {totalPages}
          </span>
          {page < totalPages && (
            <a
              href={`/categories/${slug}?page=${page + 1}`}
              className="rounded-md border border-border px-4 py-2 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Next
            </a>
          )}
        </nav>
      )}
    </div>
  );
}
