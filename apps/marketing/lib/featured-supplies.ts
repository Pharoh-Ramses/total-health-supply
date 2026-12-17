import legacyProductRefs from "@/lib/cms/legacy-product-refs.json";
import type { PublicHighlight } from "@/lib/highlights";

export const FEATURED_SUPPLIES_LABEL = "Featured supplies";

const RANKING_HEADING = /\b(best[\s-]?sellers?|top[\s-]?sellers?|most popular|#1)\b/i;
const EXPIRY_TITLE = /\b(?:exp(?:iry|iration)?)\b[^a-z0-9]{0,12}\d/i;

export function suppliesHeading(raw: string | null | undefined): string {
  const heading = raw?.replace(/\s+/g, " ").trim() ?? "";
  if (!heading || RANKING_HEADING.test(heading)) return FEATURED_SUPPLIES_LABEL;
  return heading;
}

export function isUnreviewedExpiryTitle(title: string): boolean {
  return EXPIRY_TITLE.test(title);
}

export type CuratedSupplies = {
  products: PublicHighlight[];
  missing: string[];
  heldForReview: string[];
};

const legacySkus = new Map<string, string>(Object.entries(legacyProductRefs));

export function productReference(id: string) {
  return legacySkus.get(id) ?? id;
}

export function orderCuratedHighlights(
  ids: readonly string[],
  highlights: readonly PublicHighlight[],
): CuratedSupplies {
  const byId = new Map(highlights.map((item) => [item.id, item]));
  const bySku = new Map(highlights.map((item) => [item.sku, item]));
  const products: PublicHighlight[] = [];
  const missing: string[] = [];
  const heldForReview: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const key = productReference(id);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const item = byId.get(key) ?? bySku.get(key);
    if (!item) {
      missing.push(id);
      continue;
    }
    if (isUnreviewedExpiryTitle(item.title)) {
      heldForReview.push(id);
      continue;
    }
    products.push(item);
  }
  return { products, missing, heldForReview };
}

export function collectionDiagnostics(input: {
  missing: readonly string[];
  heldForReview: readonly string[];
  unavailable: boolean;
}): string[] {
  const notes: string[] = [];
  if (input.unavailable) {
    notes.push("The public catalog read is unavailable, so these product references are hidden.");
  }
  if (input.missing.length > 0) {
    notes.push(
      `These references did not resolve from the public catalog: ${input.missing.join(", ")}.`,
    );
  }
  if (input.heldForReview.length > 0) {
    notes.push(
      `These titles look like unreviewed expiry text and stay hidden: ${input.heldForReview.join(", ")}.`,
    );
  }
  return notes;
}
