import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { ProductDetailExperience } from "@/components/product-detail-experience";
import { isVariableProduct } from "@/lib/catalog/product-variants";
import { getProductBySlug } from "@/lib/catalog/queries";
import {
  breadcrumbJsonLd,
  jsonLdGraph,
  productJsonLd,
} from "@/lib/seo/json-ld";
import { shopFrame } from "@/lib/shop-frame";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { cn, stripHtml, truncate } from "@/lib/utils";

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

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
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
  const variable = isVariableProduct(product);

  const breadcrumbItems = [
    { name: "Home", path: "/" },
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
    <div className={cn(shopFrame, "py-10 lg:py-12")}>
      <JsonLdScript
        data={jsonLdGraph([
          productJsonLd({
            name: product.title,
            description,
            sku: product.sku,
            path: productPath,
            image: product.imageUrl,
            brand: product.brand?.title ?? null,
            price: variable
              ? (product.minVariationPrice ?? product.price)
              : product.price,
            minPrice: variable ? product.minVariationPrice : null,
            maxPrice: variable ? product.maxVariationPrice : null,
            offerCount: variable ? product.variationCount : 1,
            stockStatus: product.stockStatus,
            stockConfirmed: false,
          }),
          breadcrumbJsonLd(breadcrumbItems),
        ])}
      />

      <Breadcrumbs
        items={breadcrumbItems.map((item, index) => ({
          name: item.name,
          href: index === breadcrumbItems.length - 1 ? undefined : item.path,
        }))}
      />

      <ProductDetailExperience product={product} />

      {product.categories.length > 0 && (
        <div className="mt-10">
          <h2 className="font-display text-xs font-medium uppercase tracking-wide text-muted">
            Categories
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {product.categories.map((category) => (
              <li key={category._id}>
                <Link
                  href={`/categories/${category.slug}`}
                  className="rounded-full border border-border px-3 py-1 font-display text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:bg-surface hover:text-ink"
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
