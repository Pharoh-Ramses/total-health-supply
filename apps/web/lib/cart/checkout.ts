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
  /** The listing's SKU id, which the payment plan reads. */
  skuId: string;
  slug: string;
  title: string;
  sku: string | null;
  /** A provider-only (Rx) product: invoice only, never Subscribe & Save. */
  prescription: boolean;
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

/** Totals over priced lines. A plan that removes lines summarizes what is left. */
export function summarize(
  items: CheckoutLineItem[],
  missingPriceKeys: string[] = [],
): CheckoutSummary {
  const subtotalCents = items.reduce((sum, item) => sum + item.lineTotalCents, 0);
  const listSubtotalCents = items.reduce(
    (sum, item) => sum + item.unitListPriceCents * item.quantity,
    0,
  );
  const savings = (kind: CheckoutPriceKind) =>
    items
      .filter((item) => item.priceKind === kind)
      .reduce(
        (sum, item) =>
          sum +
          Math.max(0, item.unitListPriceCents - item.unitPriceCents) *
            item.quantity,
        0,
      );
  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotalCents,
    listSubtotalCents,
    savingsCents: Math.max(0, listSubtotalCents - subtotalCents),
    companySavingsCents: savings("company"),
    subscribeSavingsCents: savings("subscribe"),
    amount: centsToDollarString(subtotalCents),
    currency: "USD",
    missingPriceKeys,
    hasSubscriptions: items.some((item) => item.purchaseType === "subscribe"),
  };
}

export async function getCheckoutSummary(cart: Cart): Promise<CheckoutSummary> {
  if (cart.items.length === 0) return summarize([]);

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

  for (const item of cart.items) {
    const product = productsById.get(item.productId);
    const unitListPrice = resolveUnitListPrice(item, product);
    if (
      !product ||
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
      item.variationWooCommerceId == null
        ? (companyPrices?.get(product._id) ?? null)
        : null;
    const variation =
      item.variationWooCommerceId == null
        ? null
        : product.variations.find(
            (entry) => entry.wooCommerceId === item.variationWooCommerceId,
          );
    const prescription = product.distributionClass === "provider_only";
    const purchaseType = prescription ? "one_time" : item.purchaseType;
    const priced = chooseUnitPrice(
      unitListPrice,
      companyCents,
      purchaseType === "subscribe",
    );
    const unitListPriceCents = dollarsToCents(unitListPrice);

    items.push({
      key: item.key,
      productId: item.productId,
      skuId: variation?.skuId ?? product._id,
      slug: item.slug,
      title: item.title,
      sku: variation ? (variation.sku ?? item.sku) : (product.sku ?? item.sku),
      prescription,
      variationWooCommerceId: item.variationWooCommerceId,
      quantity: item.quantity,
      purchaseType,
      subscriptionFrequency: purchaseType === "subscribe" ? item.subscriptionFrequency : null,
      packaging: product.packaging ?? null,
      imageUrl: product.imageUrl ?? null,
      unitListPrice,
      unitListPriceCents,
      unitPrice: priced.unitPrice,
      unitPriceCents: priced.unitPriceCents,
      discountPercent: priced.discountPercent,
      priceKind: priced.priceKind,
      lineTotalCents: priced.unitPriceCents * item.quantity,
      frequencyLabel:
        purchaseType === "subscribe"
          ? formatSubscriptionFrequency(item.subscriptionFrequency)
          : null,
    });
  }

  return summarize(items, missingPriceKeys);
}
