import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ProductCard } from "@/components/product-card";
import {
  getCategoryBySlug,
  getProductsByCategoryPage,
} from "@/lib/catalog/queries";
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

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10">
      <header className="mb-8 border-b border-border pb-6">
        <h1 className="font-display text-3xl font-semibold text-ink">
          {category.title}
        </h1>
        {category.description && (
          <p className="mt-3 max-w-3xl whitespace-pre-line text-pretty text-base leading-relaxed text-ink-secondary">
            {category.description}
          </p>
        )}
        <p className="mt-3 font-display text-sm text-muted">
          {total.toLocaleString()} products
          {totalPages > 1 && ` · Page ${page} of ${totalPages}`}
        </p>
        {category.children.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {category.children.map((child) => (
              <li key={child.slug}>
                <a
                  href={`/categories/${child.slug}`}
                  className="rounded-md border border-border px-3 py-1.5 font-display text-sm text-ink transition-colors hover:bg-surface"
                >
                  {child.title}
                </a>
              </li>
            ))}
          </ul>
        )}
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
