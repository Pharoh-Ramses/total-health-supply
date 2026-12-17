import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { CatalogProductResults } from "@/components/catalog/catalog-product-results";
import { ZoneLink } from "@/components/zone-link";
import {
  getCategoryBySlug,
  getProductsByCategoryPage,
} from "@/lib/catalog/queries";
import {
  breadcrumbJsonLd,
  collectionPageJsonLd,
  jsonLdGraph,
} from "@/lib/seo/json-ld";
import { shopFrame } from "@/lib/shop-frame";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { cn, truncate } from "@/lib/utils";

export const revalidate = 3600;

const PAGE_SIZE = 48;
const META_DESCRIPTION_MAX = 160;

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string; cursor?: string }>;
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
  const { page: pageParam, cursor } = await searchParams;
  const number = Number(pageParam);
  const page = Number.isSafeInteger(number) && number > 0 ? number : 1;
  const category = await getCategoryBySlug(slug);

  if (!category) notFound();

  const { products, total, totalPages, paging, continueCursor, prevCursor, failed } = await getProductsByCategoryPage(
    category.slug,
    page,
    PAGE_SIZE,
    page > 1 && typeof cursor === "string" ? cursor : null,
  );

  const description = categoryMetaDescription(
    category.title,
    category.metaDescription,
    category.description,
  );
  const categoryPath = `/categories/${category.slug}`;
  const byCursor = paging === "cursor";
  if (!failed && page > 1 && (byCursor ? !cursor : page > totalPages)) {
    redirect(categoryPath);
  }
  function pageHref(target: number, key: string | null) {
    if (target <= 1 || (byCursor && !key)) return categoryPath;
    const query = new URLSearchParams({ page: String(target) });
    if (key) query.set("cursor", key);
    return `${categoryPath}?${query}`;
  }
  const hasNext = byCursor ? Boolean(continueCursor) : page < totalPages;
  const breadcrumbItems = [
    { name: "Home", path: "/" },
    { name: "Categories", path: "/categories" },
    { name: category.title, path: categoryPath },
  ];

  return (
    <div className={cn(shopFrame, "py-10 lg:py-12")}>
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
        {!failed && (
          <p className="mt-4 font-display text-sm text-muted">
            {total.toLocaleString()} {total === 1 ? "product" : "products"}
            {totalPages > 1 && ` · Page ${page} of ${totalPages}`}
          </p>
        )}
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

      {products.length > 0 ? (
        <section aria-label={`${category.title} products`}>
          <CatalogProductResults products={products} view="grid" />
        </section>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-surface/60 px-6 py-16 text-center">
          <p className="font-display text-lg font-medium text-ink">
            {failed ? "We couldn’t load this department" : "No products in this category yet"}
          </p>
          <p className="mt-2 text-sm text-ink-secondary">
            Browse the{" "}
            <Link href="/products" className="text-primary hover:underline">
              full catalog
            </Link>{" "}
            or{" "}
            <ZoneLink
              href={`/request-a-quote?${new URLSearchParams({ product: category.title })}`}
              className="text-primary hover:underline"
            >
              request a quote
            </ZoneLink>.
          </p>
        </div>
      )}

      {!failed && (page > 1 || hasNext) && (
        <nav
          className="mt-10 flex items-center justify-center gap-2"
          aria-label="Pagination"
        >
          {page > 1 && (
            <Link
              href={pageHref(page - 1, prevCursor)}
              className="rounded-md border border-border px-4 py-2 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Previous
            </Link>
          )}
          <span className="px-3 font-display text-sm text-muted">
            {page} / {totalPages}
          </span>
          {hasNext && (
            <Link
              href={pageHref(page + 1, continueCursor)}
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
