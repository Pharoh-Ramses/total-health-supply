import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProductDetailExperience } from "@/components/product-detail-experience";
import { productBySlugQuery } from "@/lib/sanity/queries";
import type { ProductDetail } from "@/lib/sanity/types";
import { stripHtml } from "@/lib/utils";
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

      <ProductDetailExperience product={product} />

      {product.categories.length > 0 && (
        <div className="mt-10">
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
