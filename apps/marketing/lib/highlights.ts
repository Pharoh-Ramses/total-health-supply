export type PublicHighlight = {
  id: string;
  sku: string;
  title: string;
  slug: string;
  imageUrl: string | null;
  imageAlt: string;
  publicPrice: number;
  compareAtPrice: number | null;
  categorySlugs: readonly string[];
};

const PRIVATE_CATALOG_KEYS = [
  "wholesalePrice",
  "onHand",
  "reserved",
  "available",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function readCategorySlugs(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const slugs: string[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const slug = readString(entry.slug);
    if (slug) slugs.push(slug);
  }
  return slugs;
}

export function parsePublicHighlight(row: unknown): PublicHighlight | null {
  if (!isRecord(row)) return null;

  const id = readString(row.skuId);
  const sku = readString(row.sku);
  const title = readString(row.title);
  const slug = readString(row.slug);
  const publicPrice = readNumber(row.advertisedPrice);
  if (!id || !sku || !title || !slug || publicPrice == null) return null;

  const retailPrice = readNumber(row.retailPrice);
  const imageUrl = readString(row.imageUrl);

  const highlight: PublicHighlight = {
    id,
    sku,
    title,
    slug,
    imageUrl,
    imageAlt: title,
    publicPrice,
    compareAtPrice:
      retailPrice != null && retailPrice > publicPrice ? retailPrice : null,
    categorySlugs: readCategorySlugs(row.categories),
  };

  for (const key of PRIVATE_CATALOG_KEYS) {
    if (key in highlight) return null;
  }

  return highlight;
}
