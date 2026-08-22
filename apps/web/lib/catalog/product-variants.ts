import type { ProductListItem, ProductVariation } from "@/lib/catalog/types";
import { formatPrice } from "@/lib/utils";

function stripHtml(html: string): string {
  return html
    .replace(/&amp;/g, "&")
    .replace(/&#0*39;/g, "'")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLabelFromHtml(
  html: string | null | undefined,
  sku?: string | null,
): string | null {
  if (!html) {
    return null;
  }

  const normalizedSku = sku?.trim();
  const paragraphs = html.match(/<p[^>]*>[\s\S]*?<\/p>/gi) ?? [];
  const candidates = paragraphs.length > 0 ? paragraphs : [html];

  for (const paragraph of candidates) {
    const text = stripHtml(paragraph);
    if (!text || text.length < 8) {
      continue;
    }
    if (normalizedSku && text === normalizedSku) {
      continue;
    }
    if (text.length <= 100) {
      return text;
    }
    return `${text.slice(0, 97).trim()}…`;
  }

  return null;
}

function isSkuLikeLabel(label: string, sku: string | null | undefined): boolean {
  if (!sku) {
    return false;
  }

  return label.trim().toLowerCase() === sku.trim().toLowerCase();
}

export function isVariableProduct(
  product: Pick<ProductListItem, "productType" | "variationCount">,
): boolean {
  return (
    product.productType === "variable" &&
    (product.variationCount ?? 0) > 0
  );
}

export function getVariationPriceRange(product: ProductListItem): {
  min: number | null;
  max: number | null;
} {
  const min = product.minVariationPrice ?? product.price;
  const max = product.maxVariationPrice ?? product.price;

  if (min == null && max == null) {
    return { min: null, max: null };
  }

  return {
    min: min ?? max ?? null,
    max: max ?? min ?? null,
  };
}

export function formatListPrice(product: ProductListItem): string {
  if (!isVariableProduct(product)) {
    return formatPrice(product.price);
  }

  const { min, max } = getVariationPriceRange(product);
  if (min == null) {
    return formatPrice(product.price);
  }

  if (max != null && max !== min) {
    return `${formatPrice(min)} – ${formatPrice(max)}`;
  }

  return `From ${formatPrice(min)}`;
}

export function formatVariationCountLabel(count: number): string {
  return `${count.toLocaleString()} option${count === 1 ? "" : "s"}`;
}

export function getVariationOptionLabel(variation: ProductVariation): string {
  const attributeLabel = variation.attributes
    .map((attribute) => attribute.option)
    .filter(Boolean)
    .join(" · ");

  if (attributeLabel && !isSkuLikeLabel(attributeLabel, variation.sku)) {
    return attributeLabel;
  }

  const name = variation.name?.trim();
  if (name && !isSkuLikeLabel(name, variation.sku)) {
    return name;
  }

  const descriptionLabel = extractLabelFromHtml(
    variation.descriptionHtml,
    variation.sku,
  );
  if (descriptionLabel) {
    return descriptionLabel;
  }

  return attributeLabel || name || variation.sku || `Item ${variation.wooCommerceId}`;
}

export function getPrimaryAttributeName(
  attributeName: string | null | undefined,
  variationCount: number,
): string {
  if (attributeName) {
    return attributeName;
  }

  return variationCount === 1 ? "Option" : "Options";
}
