import type { Cart, CartItem } from "@/lib/cart/types";
import { getPayloadClient } from "@/lib/payload/client";
import { mapProductDetail } from "@/lib/payload/mappers";
import type { ProductDetail } from "@/lib/payload/types";
import { centsToDollarString, dollarsToCents } from "@/lib/square/money";

export type CheckoutLineItem = {
  key: string;
  productId: string;
  slug: string;
  title: string;
  sku: string | null;
  variationWooCommerceId: number | null;
  quantity: number;
  unitPrice: number;
  unitPriceCents: number;
  lineTotalCents: number;
};

export type CheckoutSummary = {
  items: CheckoutLineItem[];
  itemCount: number;
  subtotalCents: number;
  amount: string;
  currency: "USD";
  missingPriceKeys: string[];
};

function resolveUnitPrice(
  item: CartItem,
  product: ProductDetail | undefined,
): number | null {
  if (!product) {
    return null;
  }

  if (item.variationWooCommerceId != null) {
    const variation = product.variations.find(
      (entry) => entry.wooCommerceId === item.variationWooCommerceId,
    );
    if (variation?.price != null) {
      return variation.price;
    }
  }

  return product.price;
}

export async function getCheckoutSummary(cart: Cart): Promise<CheckoutSummary> {
  if (cart.items.length === 0) {
    return {
      items: [],
      itemCount: 0,
      subtotalCents: 0,
      amount: "0.00",
      currency: "USD",
      missingPriceKeys: [],
    };
  }

  const productIds = Array.from(new Set(cart.items.map((item) => item.productId)));
  const payload = await getPayloadClient();
  const result = await payload.find({
    collection: "products",
    depth: 1,
    limit: productIds.length,
    overrideAccess: true,
    pagination: false,
    where: {
      id: {
        in: productIds,
      },
    },
  });

  const productsById = new Map<string, ProductDetail>();
  for (const doc of result.docs) {
    const product = mapProductDetail(doc);
    if (product._id) {
      productsById.set(product._id, product);
    }
  }

  const items: CheckoutLineItem[] = [];
  const missingPriceKeys: string[] = [];

  for (const item of cart.items) {
    const unitPrice = resolveUnitPrice(item, productsById.get(item.productId));
    if (unitPrice == null) {
      missingPriceKeys.push(item.key);
      continue;
    }

    const unitPriceCents = dollarsToCents(unitPrice);
    items.push({
      key: item.key,
      productId: item.productId,
      slug: item.slug,
      title: item.title,
      sku: item.sku,
      variationWooCommerceId: item.variationWooCommerceId,
      quantity: item.quantity,
      unitPrice,
      unitPriceCents,
      lineTotalCents: unitPriceCents * item.quantity,
    });
  }

  const subtotalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);

  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotalCents,
    amount: centsToDollarString(subtotalCents),
    currency: "USD",
    missingPriceKeys,
  };
}
