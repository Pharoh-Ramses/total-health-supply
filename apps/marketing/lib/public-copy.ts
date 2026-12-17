import { isUnreviewedExpiryTitle } from "@/lib/featured-supplies";
import { parsePublicHighlight } from "@/lib/highlights";

const INTERNAL_MARKERS = [
  "wms",
  "merchandis",
  "wholesale",
  "acquisition cost",
  "assign sku",
] as const;

export function publicPromotionCopy(
  value: string | null | undefined,
): string | null {
  if (!value?.trim()) return null;
  const normalized = value.toLowerCase();
  if (INTERNAL_MARKERS.some((marker) => normalized.includes(marker))) {
    return null;
  }
  return value.trim();
}

export function publicSale(row: {
  distributionClass: string;
  skuId: string;
  sku: string;
  title: string;
  slug: string;
  advertisedPrice: number;
  retailPrice: number;
}) {
  if (row.distributionClass !== "otc") return null;
  const item = parsePublicHighlight(row);
  if (!item || !item.compareAtPrice || item.publicPrice <= 0 || isUnreviewedExpiryTitle(item.title)) {
    return null;
  }
  return {
    id: item.id,
    headline: `${item.title} · ${item.sku} · $${item.publicPrice.toFixed(2)}`,
    description: null,
    href: `/products/${encodeURIComponent(item.slug)}?sku=${encodeURIComponent(item.sku)}`,
  };
}
