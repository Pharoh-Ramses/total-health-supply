import Link from "next/link";

import { ProductCard } from "@/components/product-card";
import { ProductSearch } from "@/components/product-search";
import {
  categoriesQuery,
  featuredProductsQuery,
  productsCountQuery,
} from "@/lib/sanity/queries";
import type { CategoryItem, ProductListItem } from "@/lib/sanity/types";
import { client } from "@/sanity/lib/client";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [featured, categories, productCount] = await Promise.all([
    client.fetch<ProductListItem[]>(featuredProductsQuery),
    client.fetch<CategoryItem[]>(categoriesQuery),
    client.fetch<number>(productsCountQuery),
  ]);

  const topCategories = categories.slice(0, 8);

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-6 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-24">
          <div>
            <h1 className="max-w-xl font-display text-[clamp(2.25rem,5vw+0.5rem,3.75rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink">
              Find the right supply, right now
            </h1>
            <p className="mt-5 max-w-lg text-pretty text-lg text-ink-secondary">
              Search {productCount.toLocaleString()} medical supply products by
              name or SKU. Built for procurement teams who need speed and
              accuracy.
            </p>
            <div className="mt-8 max-w-xl">
              <ProductSearch variant="hero" autoFocus />
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/products"
                className="inline-flex h-11 items-center justify-center rounded-md border border-transparent bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
              >
                Browse catalog
              </Link>
              <Link
                href="/categories"
                className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-surface px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface-raised"
              >
                Shop by category
              </Link>
            </div>
          </div>

          <div className="relative hidden lg:block">
            <div className="aspect-[4/3] overflow-hidden rounded-lg border border-border bg-bg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=1200&q=80"
                alt="Organized medical supply shelves in a clinical storage room"
                className="size-full object-cover"
              />
            </div>
            <div className="absolute -bottom-4 -left-4 rounded-lg border border-border bg-bg px-5 py-4 shadow-[var(--shadow-dropdown)]">
              <p className="font-display text-2xl font-semibold text-ink">
                {productCount.toLocaleString()}+
              </p>
              <p className="font-display text-sm text-muted">Products indexed</p>
            </div>
          </div>
        </div>
      </section>

      {topCategories.length > 0 && (
        <section className="mx-auto w-full max-w-7xl px-6 py-14">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold text-ink">
                Shop by category
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                Navigate our catalog by department
              </p>
            </div>
            <Link
              href="/categories"
              className="font-display text-sm font-medium text-primary hover:underline"
            >
              View all
            </Link>
          </div>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {topCategories.map((category) => (
              <li key={category._id}>
                <Link
                  href={`/categories/${category.slug}`}
                  className="flex items-center justify-between rounded-lg border border-border bg-bg px-4 py-3.5 transition-colors hover:border-border-strong hover:bg-surface"
                >
                  <span className="font-display text-sm font-medium text-ink">
                    {category.title}
                  </span>
                  <span className="font-display text-xs text-muted">
                    {category.productCount.toLocaleString()}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {featured.length > 0 && (
        <section className="border-t border-border bg-surface/50">
          <div className="mx-auto w-full max-w-7xl px-6 py-14">
            <h2 className="font-display text-2xl font-semibold text-ink">
              Featured products
            </h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {featured.map((product, index) => (
                <ProductCard
                  key={product._id}
                  product={product}
                  priority={index < 4}
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
