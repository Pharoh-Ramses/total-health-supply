import type { Metadata } from "next";
import Link from "next/link";
import { legacyProductAlias } from "@ths/site-routing/legacy";
import { notFound, redirect } from "next/navigation";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLdScript } from "@/components/json-ld";
import { ProductDetailExperience } from "@/components/product-detail-experience";
import { ZoneLink } from "@/components/zone-link";
import {
  isListedCategory,
  isVariableProduct,
} from "@/lib/catalog/product-variants";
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
  searchParams: Promise<{ sku?: string | string[] }>;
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

export default async function ProductPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) {
    const alias = legacyProductAlias(slug);
    if (alias && alias !== `/products/${slug}`) redirect(alias);
    notFound();
  }

  const { sku } = await searchParams;
  const requested = typeof sku === "string" ? sku.trim() : "";
  const selected = requested && product.variations.find(item => item.sku === requested);
  if (requested && !selected && (product.variations.length > 0 || product.sku !== requested)) {
    return (
      <div className={cn(shopFrame, "space-y-4 py-10")}>
        <h1 className="font-display text-2xl font-semibold">This option is unavailable</h1>
        <p className="break-words">We couldn’t find SKU {requested} for {product.title}.</p>
        <Link href={`/products/${product.slug}`} className="text-primary underline">
          View current options
        </Link>{" or "}
        <ZoneLink href={`/request-a-quote?${new URLSearchParams({ sku: requested })}`} className="text-primary underline">
          request a quote
        </ZoneLink>.
      </div>
    );
  }

  const description = productPlainDescription(
    product.shortDescriptionHtml,
    product.descriptionHtml,
    product.title,
  );
  const productPath = `/products/${product.slug}`;
  const variable = isVariableProduct(product);
  const department = product.categories.find(isListedCategory);

  const breadcrumbItems = [
    { name: "Products", path: "/products" },
    ...(department
      ? [{ name: department.title, path: `/categories/${department.slug}` }]
      : []),
    { name: product.title, path: productPath },
  ];

  return (
    <div className={cn(shopFrame, "py-6 lg:py-10")}>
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
            distributionClass: product.distributionClass,
          }),
          breadcrumbJsonLd(breadcrumbItems),
        ])}
      />

      <div className="w-full max-w-[80rem]">
        <Breadcrumbs
          items={breadcrumbItems.map((item, index) => ({
            name: item.name,
            href: index === breadcrumbItems.length - 1 ? undefined : item.path,
          }))}
        />

        <ProductDetailExperience
          key={requested || slug}
          product={selected ? { ...product, selectedSkuId: selected.skuId } : product}
        />
      </div>
    </div>
  );
}
