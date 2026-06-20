import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StockBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { productBySlugQuery } from "@/lib/sanity/queries";
import type { ProductDetail } from "@/lib/sanity/types";
import { formatPrice, stripHtml } from "@/lib/utils";
import { client } from "@/sanity/lib/client";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await client.fetch<ProductDetail | null>(productBySlugQuery, {
    slug,
  });

  if (!product) return { title: "Product not found" };

  return {
    title: product.title,
    description: stripHtml(product.shortDescriptionHtml) || undefined,
  };
}

export default async function ProductPage({ params }: PageProps) {
  const { slug } = await params;
  const product = await client.fetch<ProductDetail | null>(productBySlugQuery, {
    slug,
  });

  if (!product) notFound();

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10">
      <nav className="mb-6 font-display text-sm text-muted">
        <Link href="/products" className="hover:text-primary">
          Catalog
        </Link>
        {product.categories[0] && (
          <>
            <span className="mx-2">/</span>
            <Link
              href={`/categories/${product.categories[0].slug}`}
              className="hover:text-primary"
            >
              {product.categories[0].title}
            </Link>
          </>
        )}
        <span className="mx-2">/</span>
        <span className="text-ink-secondary">{product.title}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div className="relative aspect-square overflow-hidden rounded-lg border border-border bg-surface">
          {product.imageUrl ? (
            <Image
              src={product.imageUrl}
              alt={product.imageAlt ?? product.title}
              fill
              sizes="(max-width: 1024px) 100vw, 480px"
              className="object-contain p-6"
              priority
            />
          ) : (
            <div className="flex size-full items-center justify-center font-display text-sm text-muted">
              No image available
            </div>
          )}
        </div>

        <div>
          <div className="flex flex-wrap items-start gap-3">
            <StockBadge status={product.stockStatus} />
            {product.onSale && (
              <span className="rounded-sm bg-danger-subtle px-2.5 py-0.5 font-display text-xs font-medium text-danger">
                On sale
              </span>
            )}
          </div>

          <h1 className="mt-4 font-display text-[clamp(1.75rem,3vw,2.25rem)] font-semibold leading-tight text-ink">
            {product.title}
          </h1>

          {product.sku && (
            <p className="mt-2 font-display text-sm text-muted">
              SKU <span className="font-medium text-ink-secondary">{product.sku}</span>
            </p>
          )}

          <div className="mt-6 flex items-baseline gap-3">
            <p className="font-display text-3xl font-semibold text-ink">
              {formatPrice(product.price)}
            </p>
            {product.onSale && product.regularPrice != null && (
              <p className="font-display text-lg text-muted line-through">
                {formatPrice(product.regularPrice)}
              </p>
            )}
          </div>

          {product.shortDescriptionHtml && (
            <div
              className="prose-product mt-6 max-w-prose text-pretty text-ink-secondary"
              dangerouslySetInnerHTML={{ __html: product.shortDescriptionHtml }}
            />
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" disabled={product.stockStatus === "outofstock"}>
              {product.stockStatus === "outofstock"
                ? "Out of stock"
                : "Add to order"}
            </Button>
            <Button variant="secondary" size="lg">
              Request quote
            </Button>
          </div>

          <dl className="mt-10 grid gap-4 border-t border-border pt-8 sm:grid-cols-2">
            {product.brand && (
              <div>
                <dt className="font-display text-xs font-medium text-muted">
                  Brand
                </dt>
                <dd className="mt-1 font-display text-sm text-ink">
                  {product.brand.title}
                </dd>
              </div>
            )}
            {product.weight && (
              <div>
                <dt className="font-display text-xs font-medium text-muted">
                  Weight
                </dt>
                <dd className="mt-1 font-display text-sm text-ink">
                  {product.weight}
                </dd>
              </div>
            )}
            {product.manageStock && product.stockQuantity != null && (
              <div>
                <dt className="font-display text-xs font-medium text-muted">
                  Available quantity
                </dt>
                <dd className="mt-1 font-display text-sm text-ink">
                  {product.stockQuantity.toLocaleString()}
                </dd>
              </div>
            )}
          </dl>

          {product.categories.length > 0 && (
            <div className="mt-8">
              <p className="font-display text-xs font-medium text-muted">
                Categories
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {product.categories.map((category) => (
                  <li key={category._id}>
                    <Link
                      href={`/categories/${category.slug}`}
                      className="rounded-md border border-border px-3 py-1 font-display text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
                    >
                      {category.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {product.descriptionHtml && (
        <section className="mt-16 border-t border-border pt-10">
          <h2 className="font-display text-xl font-semibold text-ink">
            Product details
          </h2>
          <div
            className="prose-product mt-4 max-w-3xl text-pretty text-ink-secondary"
            dangerouslySetInnerHTML={{ __html: product.descriptionHtml }}
          />
        </section>
      )}
    </div>
  );
}
