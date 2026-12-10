import type { ProductListItem, ProductVariation } from "@/lib/catalog/types";

export const RX_ONLY_LABEL = "Rx: licensed practitioners only";

/** A provider-only (Rx) product. Its price and Add to cart show only to a shopper whose client has Rx approval. */
export function isRxProduct(product: Pick<ProductListItem, "distributionClass">): boolean {
  return product.distributionClass === "provider_only";
}

type ListPrice = Pick<ProductListItem, "price" | "regularPrice" | "onSale" | "minVariationPrice" | "maxVariationPrice">;

const NO_LIST_PRICE: ListPrice = {
  price: null,
  regularPrice: null,
  onSale: false,
  minVariationPrice: null,
  maxVariationPrice: null,
};

const NO_VARIATION_PRICE: Pick<ProductVariation, "price" | "regularPrice" | "salePrice" | "onSale"> = {
  price: null,
  regularPrice: null,
  salePrice: null,
  onSale: false,
};

/**
 * The product as a public page shows it. An Rx product loses every price, so
 * no shared page, card, JSON-LD, or search result carries one.
 */
export function withoutRxPrice<T extends ProductListItem & { variations?: ProductVariation[] }>(product: T): T {
  if (!isRxProduct(product)) return product;
  return {
    ...product,
    ...NO_LIST_PRICE,
    ...(product.variations
      ? { variations: product.variations.map((variation) => ({ ...variation, ...NO_VARIATION_PRICE })) }
      : {}),
  };
}

/** `product` with the list price of `priced`, the same product read for a shopper with Rx approval. */
export function withListPrice<T extends ProductListItem>(product: T, priced: ListPrice): T {
  return {
    ...product,
    price: priced.price,
    regularPrice: priced.regularPrice,
    onSale: priced.onSale,
    minVariationPrice: priced.minVariationPrice,
    maxVariationPrice: priced.maxVariationPrice,
  };
}
