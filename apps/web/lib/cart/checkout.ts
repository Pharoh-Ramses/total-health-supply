import { loadCompanyPrices } from "@/lib/cart/account-prices";
import type { Cart, CartItem } from "@/lib/cart/types";
import {
  applySubscribeAndSaveDiscount,
  formatSubscriptionFrequency,
  SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
  type PurchaseType,
  type SubscriptionFrequency,
} from "@/lib/cart/subscribe";
import { getProductsByIds } from "@/lib/catalog/queries";
import type { ProductDetail } from "@/lib/catalog/types";
import { centsToDollarString, dollarsToCents } from "@/lib/square/money";

export type CheckoutPriceKind = "retail" | "company" | "subscribe";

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
  packaging: string | null;
  imageUrl: string | null;
  unitListPrice: number;
  unitListPriceCents: number;
  unitPrice: number;
  unitPriceCents: number;
  discountPercent: number;
  priceKind: CheckoutPriceKind;
  lineTotalCents: number;
  frequencyLabel: string | null;
};

export type CheckoutSummary = {
  items: CheckoutLineItem[];
  itemCount: number;
  subtotalCents: number;
  listSubtotalCents: number;
  savingsCents: number;
  companySavingsCents: number;
  subscribeSavingsCents: number;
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
    return variation?.price ?? null;
  }

  return product.price;
}

function chooseUnitPrice(
  unitListPrice: number,
  companyCents: number | null,
  subscribe: boolean,
): {
  unitPrice: number;
  unitPriceCents: number;
  priceKind: CheckoutPriceKind;
  discountPercent: number;
} {
  const listCents = dollarsToCents(unitListPrice);
  const eligibleCompany =
    companyCents != null && companyCents > 0 && companyCents < listCents
      ? companyCents
      : null;

  if (!subscribe) {
    if (eligibleCompany == null) {
      return {
        unitPrice: unitListPrice,
        unitPriceCents: listCents,
        priceKind: "retail",
        discountPercent: 0,
      };
    }
    return {
      unitPrice: eligibleCompany / 100,
      unitPriceCents: eligibleCompany,
      priceKind: "company",
      discountPercent: 0,
    };
  }

  const subscribePrice = applySubscribeAndSaveDiscount(unitListPrice);
  const subscribeCents = dollarsToCents(subscribePrice);
  if (eligibleCompany != null && eligibleCompany <= subscribeCents) {
    return {
      unitPrice: eligibleCompany / 100,
      unitPriceCents: eligibleCompany,
      priceKind: "company",
      discountPercent: 0,
    };
  }

  return {
    unitPrice: subscribePrice,
    unitPriceCents: subscribeCents,
    priceKind: "subscribe",
    discountPercent: SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
  };
}

export async function getCheckoutSummary(cart: Cart): Promise<CheckoutSummary> {
  if (cart.items.length === 0) {
    return {
      items: [],
      itemCount: 0,
      subtotalCents: 0,
      listSubtotalCents: 0,
      savingsCents: 0,
      companySavingsCents: 0,
      subscribeSavingsCents: 0,
      amount: "0.00",
      currency: "USD",
      missingPriceKeys: [],
      hasSubscriptions: false,
    };
  }

  const productIds = Array.from(
    new Set(cart.items.map((item) => item.productId)),
  );
  const [products, companyPrices] = await Promise.all([
    getProductsByIds(productIds),
    loadCompanyPrices(),
  ]);
  const productsById = new Map<string, ProductDetail>();
  for (const product of products) {
    productsById.set(product._id, product);
    if (product.sku) {
      productsById.set(product.sku, product);
    }
  }

  const items: CheckoutLineItem[] = [];
  const missingPriceKeys: string[] = [];
  let companySavingsCents = 0;
  let subscribeSavingsCents = 0;

  for (const item of cart.items) {
    const product = productsById.get(item.productId);
    const unitListPrice = resolveUnitListPrice(item, product);
    if (
      unitListPrice == null ||
      !Number.isFinite(unitListPrice) ||
      unitListPrice <= 0
    ) {
      missingPriceKeys.push(item.key);
      continue;
    }

    // Negotiated prices are keyed by the listing SKU id. A variation price is a
    // different unit, and this catalog line does not carry that variation's SKU id.
    const companyCents =
      item.variationWooCommerceId == null && product
        ? (companyPrices?.get(product._id) ?? null)
        : null;
    const priced = chooseUnitPrice(
      unitListPrice,
      companyCents,
      item.purchaseType === "subscribe",
    );
    const unitListPriceCents = dollarsToCents(unitListPrice);
    const lineSavingsCents = Math.max(
      0,
      unitListPriceCents - priced.unitPriceCents,
    ) * item.quantity;
    if (priced.priceKind === "company") companySavingsCents += lineSavingsCents;
    if (priced.priceKind === "subscribe") subscribeSavingsCents += lineSavingsCents;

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
      packaging: product?.packaging ?? null,
      imageUrl: product?.imageUrl ?? null,
      unitListPrice,
      unitListPriceCents,
      unitPrice: priced.unitPrice,
      unitPriceCents: priced.unitPriceCents,
      discountPercent: priced.discountPercent,
      priceKind: priced.priceKind,
      lineTotalCents: priced.unitPriceCents * item.quantity,
      frequencyLabel:
        item.purchaseType === "subscribe"
          ? formatSubscriptionFrequency(item.subscriptionFrequency)
          : null,
    });
  }

  const subtotalCents = items.reduce(
    (sum, item) => sum + item.lineTotalCents,
    0,
  );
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
    companySavingsCents,
    subscribeSavingsCents,
    amount: centsToDollarString(subtotalCents),
    currency: "USD",
    missingPriceKeys,
    hasSubscriptions: items.some((item) => item.purchaseType === "subscribe"),
  };
}
