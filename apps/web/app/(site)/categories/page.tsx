import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
import { getCategoriesWithProductCounts } from "@/lib/catalog/queries";
import type { CategoryItem } from "@/lib/catalog/types";
import { collectionPageJsonLd } from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const revalidate = 3600;

const CATEGORIES_TITLE = "Medical supply categories";
const CATEGORIES_DESCRIPTION =
  "Shop medical supply departments for clinics and care facilities — wound care, OR, diagnostics, PPE, and more with published pricing.";

export const metadata: Metadata = buildPageMetadata({
  title: CATEGORIES_TITLE,
  description: CATEGORIES_DESCRIPTION,
  path: "/categories",
});

export default async function CategoriesPage() {
  const categories: CategoryItem[] = await getCategoriesWithProductCounts();

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:py-12">
      {categories.length > 0 ? (
        <JsonLdScript
          data={collectionPageJsonLd({
            name: CATEGORIES_TITLE,
            description: CATEGORIES_DESCRIPTION,
            path: "/categories",
            items: categories.map((category) => ({
              name: category.title,
              path: `/categories/${category.slug}`,
            })),
          })}
        />
      ) : null}

      <Breadcrumbs
        items={[
          { name: "Home", href: "/" },
          { name: "Categories" },
        ]}
      />

      <PageHeader
        eyebrow="Departments"
        title="Categories"
        description={`${categories.length} departments across our wholesale medical catalog.`}
      />

      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((category) => (
          <li key={category._id}>
            <Link
              href={`/categories/${category.slug}`}
              className="group flex items-center justify-between rounded-xl border border-border bg-bg px-5 py-4 transition-[border-color,box-shadow,transform] duration-[var(--duration-fast)] hover:border-border-strong hover:bg-surface hover:shadow-[var(--shadow-dropdown)] active:scale-[0.99] motion-reduce:transform-none"
            >
              <span className="font-display font-medium text-ink group-hover:text-primary">
                {category.title}
              </span>
              <span className="rounded-full bg-surface px-2.5 py-0.5 font-display text-xs font-medium text-muted">
                {category.productCount.toLocaleString()}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
