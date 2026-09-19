import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { ProductCard } from "@/components/product-card";
import {
  getCategoryBySlug,
  getProductsByCategoryPage,
} from "@/lib/catalog/queries";
import {
  breadcrumbJsonLd,
  collectionPageJsonLd,
  jsonLdGraph,
} from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { truncate } from "@/lib/utils";

export const revalidate = 3600;

const PAGE_SIZE = 48;
const META_DESCRIPTION_MAX = 160;

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
};

function categoryMetaDescription(
  title: string,
  metaDescription: string | null | undefined,
  description: string | null,
): string {
  if (metaDescription?.trim()) {
    return metaDescription.trim();
  }
  if (description?.trim()) {
    return truncate(description.trim(), META_DESCRIPTION_MAX);
  }
  return `Browse ${title} medical supplies for clinics and care facilities. Clear pricing and stock status from Total Health Supply.`;
}

export async function generateMetadata({
  params,
  searchParams,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? 1) || 1);
  const category = await getCategoryBySlug(slug);

  if (!category) {
    return buildPageMetadata({
      title: "Category not found",
      path: `/categories/${slug}`,
      noIndex: true,
    });
  }

  return buildPageMetadata({
    title: category.title,
    description: categoryMetaDescription(
      category.title,
      category.metaDescription,
      category.description,
    ),
    path: `/categories/${category.slug}`,
    noIndex: page !== 1,
  });
}

export default async function CategoryPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number(pageParam ?? 1) || 1);
  const category = await getCategoryBySlug(slug);

  if (!category) notFound();

  const { products, total } = await getProductsByCategoryPage(
    category.slug,
    page,
    PAGE_SIZE,
  );

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const description = categoryMetaDescription(
    category.title,
    category.metaDescription,
    category.description,
  );
  const categoryPath = `/categories/${category.slug}`;
  const breadcrumbItems = [
    { name: "Home", path: "/" },
    { name: "Categories", path: "/categories" },
    { name: category.title, path: categoryPath },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:py-12">
      <JsonLdScript
        data={jsonLdGraph([
          breadcrumbJsonLd(breadcrumbItems),
          ...(page === 1
            ? [
                collectionPageJsonLd({
                  name: category.title,
                  description,
                  path: categoryPath,
                  items: products.map((product) => ({
                    name: product.title,
                    path: `/products/${product.slug}`,
                    image: product.imageUrl,
                  })),
                }),
              ]
            : []),
        ])}
      />

      <Breadcrumbs
        items={[
          { name: "Home", href: "/" },
          { name: "Categories", href: "/categories" },
          { name: category.title },
        ]}
      />

      <header className="mb-8 border-b border-border pb-8">
        <p className="font-display text-sm font-semibold tracking-tight text-primary">
          Department
        </p>
        <h1 className="mt-2 font-display text-[clamp(1.85rem,3vw,2.5rem)] font-semibold leading-tight tracking-[-0.03em] text-ink">
          {category.title}
        </h1>
        {category.description && (
          <p className="mt-4 max-w-3xl whitespace-pre-line text-pretty text-base leading-relaxed text-ink-secondary">
            {category.description}
          </p>
        )}
        <p className="mt-4 font-display text-sm text-muted">
          {total.toLocaleString()} products
          {totalPages > 1 && ` · Page ${page} of ${totalPages}`}
        </p>
        {category.children.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-2">
            {category.children.map((child) => (
              <li key={child.slug}>
                <Link
                  href={`/categories/${child.slug}`}
                  className="inline-flex rounded-full border border-border bg-bg px-3 py-1.5 font-display text-sm text-ink transition-colors hover:border-border-strong hover:bg-surface"
                >
                  {child.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </header>

      <section aria-label={`${category.title} products`}>
        <div className="divide-y divide-border rounded-xl border border-border bg-bg px-4 sm:px-5">
          {products.map((product, index) => (
            <ProductCard
              key={product._id}
              product={product}
              layout="row"
              priority={index < 6}
              titleAs="h2"
            />
          ))}
        </div>
      </section>

      {products.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-surface/60 px-6 py-16 text-center">
          <p className="font-display text-lg font-medium text-ink">
            No products in this category yet
          </p>
          <p className="mt-2 text-sm text-ink-secondary">
            Browse the{" "}
            <Link href="/products" className="text-primary hover:underline">
              full catalog
            </Link>{" "}
            or another department.
          </p>
        </div>
      )}

      {totalPages > 1 && (
        <nav
          className="mt-10 flex items-center justify-center gap-2"
          aria-label="Pagination"
        >
          {page > 1 && (
            <Link
              href={
                page - 1 === 1
                  ? `/categories/${slug}`
                  : `/categories/${slug}?page=${page - 1}`
              }
              className="rounded-md border border-border px-4 py-2 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Previous
            </Link>
          )}
          <span className="px-3 font-display text-sm text-muted">
            {page} / {totalPages}
          </span>
          {page < totalPages && (
            <Link
              href={`/categories/${slug}?page=${page + 1}`}
              className="rounded-md border border-border px-4 py-2 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Next
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
