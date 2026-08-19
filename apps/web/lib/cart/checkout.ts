import type { Cart, CartItem } from "@/lib/cart/types";
import {
  applySubscribeAndSaveDiscount,
  formatSubscriptionFrequency,
  SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
  type PurchaseType,
  type SubscriptionFrequency,
} from "@/lib/cart/subscribe";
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
  purchaseType: PurchaseType;
  subscriptionFrequency: SubscriptionFrequency | null;
  unitListPrice: number;
  unitListPriceCents: number;
  unitPrice: number;
  unitPriceCents: number;
  discountPercent: number;
  lineTotalCents: number;
  frequencyLabel: string | null;
};

export type CheckoutSummary = {
  items: CheckoutLineItem[];
  itemCount: number;
  subtotalCents: number;
  listSubtotalCents: number;
  savingsCents: number;
  amount: string;
  currency: "USD";
  missingPriceKeys: string[];
  hasSubscriptions: boolean;
};

function resolveUnitListPrice(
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
      listSubtotalCents: 0,
      savingsCents: 0,
      amount: "0.00",
      currency: "USD",
      missingPriceKeys: [],
      hasSubscriptions: false,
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
    const unitListPrice = resolveUnitListPrice(
      item,
      productsById.get(item.productId),
    );
    if (unitListPrice == null) {
      missingPriceKeys.push(item.key);
      continue;
    }

    const isSubscribe = item.purchaseType === "subscribe";
    const discountPercent = isSubscribe ? SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT : 0;
    const unitPrice = isSubscribe
      ? applySubscribeAndSaveDiscount(unitListPrice)
      : unitListPrice;
    const unitListPriceCents = dollarsToCents(unitListPrice);
    const unitPriceCents = dollarsToCents(unitPrice);

    items.push({
      key: item.key,
      productId: item.productId,
      slug: item.slug,
      title: item.title,
      sku: item.sku,
      variationWooCommerceId: item.variationWooCommerceId,
      quantity: item.quantity,
      purchaseType: item.purchaseType,
      subscriptionFrequency: item.subscriptionFrequency,
      unitListPrice,
      unitListPriceCents,
      unitPrice,
      unitPriceCents,
      discountPercent,
      lineTotalCents: unitPriceCents * item.quantity,
      frequencyLabel: isSubscribe
        ? formatSubscriptionFrequency(item.subscriptionFrequency)
        : null,
    });
  }

  const subtotalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
  const listSubtotalCents = items.reduce(
    (sum, item) => sum + item.unitListPriceCents * item.quantity,
    0,
  );

  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotalCents,
    listSubtotalCents,
    savingsCents: Math.max(0, listSubtotalCents - subtotalCents),
    amount: centsToDollarString(subtotalCents),
    currency: "USD",
    missingPriceKeys,
    hasSubscriptions: items.some((item) => item.purchaseType === "subscribe"),
  };
}
