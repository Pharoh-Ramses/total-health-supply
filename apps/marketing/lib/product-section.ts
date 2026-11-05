import type { PublicHighlight } from "@/lib/highlights";

export type ProductSectionState =
  | { mode: "grid" }
  | { mode: "shop-cta"; href: "/products"; label: "Shop supplies" };

type CollectionProducts = {
  products: readonly PublicHighlight[];
};

export function productSectionState(
  products: readonly PublicHighlight[],
  collections: readonly CollectionProducts[],
): ProductSectionState {
  const listed =
    products.length +
    collections.reduce((count, collection) => count + collection.products.length, 0);
  if (listed > 0) return { mode: "grid" };
  return { mode: "shop-cta", href: "/products", label: "Shop supplies" };
}
