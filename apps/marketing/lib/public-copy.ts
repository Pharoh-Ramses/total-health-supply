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
