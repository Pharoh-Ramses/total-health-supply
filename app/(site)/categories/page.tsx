import type { Metadata } from "next";
import Link from "next/link";

import { categoriesQuery } from "@/lib/sanity/queries";
import type { CategoryItem } from "@/lib/sanity/types";
import { client } from "@/sanity/lib/client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Categories",
  description: "Browse medical supply categories.",
};

export default async function CategoriesPage() {
  const categories = await client.fetch<CategoryItem[]>(categoriesQuery);

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10">
      <header className="mb-8 border-b border-border pb-6">
        <h1 className="font-display text-3xl font-semibold text-ink">
          Categories
        </h1>
        <p className="mt-2 text-ink-secondary">
          {categories.length} departments across our catalog
        </p>
      </header>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((category) => (
          <li key={category._id}>
            <Link
              href={`/categories/${category.slug}`}
              className="flex items-center justify-between rounded-lg border border-border px-5 py-4 transition-colors hover:border-border-strong hover:bg-surface"
            >
              <span className="font-display font-medium text-ink">
                {category.title}
              </span>
              <span className="font-display text-sm text-muted">
                {category.productCount.toLocaleString()}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
