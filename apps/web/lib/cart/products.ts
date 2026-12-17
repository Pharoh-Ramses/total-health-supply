import { getProductsByIds } from "@/lib/catalog/queries";
import type { ProductDetail } from "@/lib/catalog/types";
import type { CartItem } from "./types";

export async function currentCartProducts(items: CartItem[]) {
  const productIds = Array.from(new Set(items.map((item) => item.productId)));
  const products = await getProductsByIds(productIds);
  const productsById = new Map<string, ProductDetail>();
  for (const product of products) {
    productsById.set(product._id, product);
    if (product.sku) {
      productsById.set(product.sku, product);
    }
  }
  return productsById;
}

export function resolveUnitListPrice(
  item: CartItem,
  product: ProductDetail | undefined,
): number | null {
  if (!product || item.needsQuantity) {
    return null;
  }

  if (item.variationWooCommerceId != null) {
    const variation = product.variations.find(
      (entry) => entry.wooCommerceId === item.variationWooCommerceId,
    );
    return variation?.price ?? null;
  }

  return product.price;
}
