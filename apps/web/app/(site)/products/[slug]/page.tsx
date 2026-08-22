import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ProductDetailExperience } from "@/components/product-detail-experience";
import { getProductBySlug } from "@/lib/catalog/queries";
import {
  breadcrumbJsonLd,
  productJsonLd,
  serializeJsonLd,
} from "@/lib/seo/json-ld";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { stripHtml, truncate } from "@/lib/utils";

export const revalidate = 3600;

const META_DESCRIPTION_MAX = 160;

type PageProps = {
  params: Promise<{ slug: string }>;
};

/** Full plain-text description for Product JSON-LD (not length-capped). */
function productPlainDescription(
  shortDescriptionHtml: string | null,
  descriptionHtml: string | null,
  title: string,
): string {
  const short = stripHtml(shortDescriptionHtml);
  if (short) return short;

  const long = stripHtml(descriptionHtml);
  if (long) return long;

  return `${title} — medical supplies from Total Health Supply. Clear pricing and stock status for clinics and care facilities.`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) {
    return buildPageMetadata({
      title: "Product not found",
      path: `/products/${slug}`,
      noIndex: true,
    });
  }

  const plain = productPlainDescription(
    product.shortDescriptionHtml,
    product.descriptionHtml,
    product.title,
  );

  return buildPageMetadata({
    title: product.title,
    description: truncate(plain, META_DESCRIPTION_MAX),
    path: `/products/${product.slug}`,
    image: product.imageUrl,
    noIndex: product.stockStatus === "outofstock",
  });
}

export default async function ProductPage({ params }: PageProps) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) notFound();

  const description = productPlainDescription(
    product.shortDescriptionHtml,
    product.descriptionHtml,
    product.title,
  );
  const productPath = `/products/${product.slug}`;

  const breadcrumbItems = [
    { name: "Catalog", path: "/products" },
    ...(product.categories[0]
      ? [
          {
            name: product.categories[0].title,
            path: `/categories/${product.categories[0].slug}`,
          },
        ]
      : []),
    { name: product.title, path: productPath },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10">
      {product.stockStatus !== "outofstock" && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(
              productJsonLd({
                name: product.title,
                description,
                sku: product.sku,
                path: productPath,
                image: product.imageUrl,
                brand: product.brand?.title ?? null,
              }),
            ),
          }}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(breadcrumbJsonLd(breadcrumbItems)),
        }}
      />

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
