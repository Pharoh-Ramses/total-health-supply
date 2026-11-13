import type { Metadata } from "next";
import Link from "next/link";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { ZoneLink } from "@/components/zone-link";
import { JsonLdScript } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
import { getCategoriesWithProductCounts } from "@/lib/catalog/queries";
import type { CategoryItem } from "@/lib/catalog/types";
import { collectionPageJsonLd } from "@/lib/seo/json-ld";
import { shopFrame } from "@/lib/shop-frame";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { cn } from "@/lib/utils";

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
    <div className={cn(shopFrame, "py-10 lg:py-12")}>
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

      <Breadcrumbs
        items={[
          { name: "Home", href: "/" },
          { name: "Categories" },
        ]}
      />

      <PageHeader
        title="Departments"
        description={`${categories.length} departments across our wholesale medical catalog.`}
      />

      {categories.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-border bg-surface px-6 py-16 text-center">
          <p className="font-display text-lg font-medium text-ink">
            Departments are loading
          </p>
          <p className="mx-auto mt-2 max-w-md text-pretty text-ink-secondary">
            The catalog import may still be in progress. Search the full product
            list or reach customer care if you need a SKU in the meantime.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/products"
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
            >
              Browse catalog
            </Link>
            <ZoneLink
              href="/contact"
              className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Contact us
            </ZoneLink>
          </div>
        </div>
      ) : (
        <ul className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] sm:gap-4">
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
      )}
    </div>
  );
}
