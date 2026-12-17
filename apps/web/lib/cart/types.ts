import { validQuantity } from "./quantity";
import {
  isPurchaseType,
  isSubscriptionFrequency,
  type PurchaseType,
  type SubscriptionFrequency,
} from "./subscribe";

const CART_COOKIE = "ths-cart";
const CART_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export type CartItem = {
  key: string;
  productId: string;
  slug: string;
  title: string;
  sku: string | null;
  variationWooCommerceId: number | null;
  quantity: number;
  needsQuantity?: boolean;
  purchaseType: PurchaseType;
  subscriptionFrequency: SubscriptionFrequency | null;
};

export type Cart = {
  revision?: number;
  items: CartItem[];
  updatedAt: string;
};

export function buildCartItemKey(
  productId: string,
  variationWooCommerceId: number | null,
  purchaseType: PurchaseType = "one_time",
  subscriptionFrequency: SubscriptionFrequency | null = null,
): string {
  const base = variationWooCommerceId
    ? `${productId}:${variationWooCommerceId}`
    : productId;

  if (purchaseType === "subscribe" && subscriptionFrequency) {
    return `${base}:subscribe:${subscriptionFrequency}`;
  }

  return `${base}:one_time`;
}

export function createCartItem(input: {
  productId: string;
  slug: string;
  title: string;
  sku?: string | null;
  variationWooCommerceId?: number | null;
  quantity: number;
  purchaseType?: PurchaseType;
  subscriptionFrequency?: SubscriptionFrequency | null;
}): CartItem {
  const variationWooCommerceId = input.variationWooCommerceId ?? null;
  const purchaseType = input.purchaseType ?? "one_time";
  const subscriptionFrequency =
    purchaseType === "subscribe"
      ? (input.subscriptionFrequency ?? "monthly")
      : null;

  return {
    key: buildCartItemKey(
      input.productId,
      variationWooCommerceId,
      purchaseType,
      subscriptionFrequency,
    ),
    productId: input.productId,
    slug: input.slug,
    title: input.title,
    sku: input.sku ?? null,
    variationWooCommerceId,
    quantity: input.quantity,
    purchaseType,
    subscriptionFrequency,
  };
}

export function mergeCartItems(
  existing: CartItem[],
  incoming: CartItem[],
): CartItem[] {
  const merged = new Map(existing.map((item) => [item.key, { ...item }]));

  for (const item of incoming) {
    const current = merged.get(item.key);
    if (current && !current.needsQuantity) {
      current.quantity += item.quantity;
    } else {
      merged.set(item.key, { ...item });
    }
  }

  return Array.from(merged.values());
}

export function emptyCart(): Cart {
  return { items: [], updatedAt: new Date().toISOString() };
}

function normalizeCartItem(
  item: Partial<CartItem> & Record<string, unknown>,
): CartItem | null {
  if (
    typeof item !== "object" ||
    item === null ||
    typeof item.key !== "string" ||
    typeof item.productId !== "string" ||
    typeof item.slug !== "string" ||
    typeof item.title !== "string" ||
    typeof item.quantity !== "number"
  ) {
    return null;
  }

  const purchaseType = isPurchaseType(item.purchaseType)
    ? item.purchaseType
    : "one_time";
  const subscriptionFrequency =
    purchaseType === "subscribe" &&
    isSubscriptionFrequency(item.subscriptionFrequency)
      ? item.subscriptionFrequency
      : purchaseType === "subscribe"
        ? "monthly"
        : null;

  return {
    key: buildCartItemKey(
      item.productId,
      typeof item.variationWooCommerceId === "number"
        ? item.variationWooCommerceId
        : null,
      purchaseType,
      subscriptionFrequency,
    ),
    productId: item.productId,
    slug: item.slug,
    title: item.title,
    sku: typeof item.sku === "string" ? item.sku : null,
    variationWooCommerceId:
      typeof item.variationWooCommerceId === "number"
        ? item.variationWooCommerceId
        : null,
    ...(validQuantity(item.quantity)
      ? { quantity: item.quantity }
      : { quantity: 1, needsQuantity: true }),
    purchaseType,
    subscriptionFrequency,
  };
}

export function parseCart(raw: string | undefined): Cart {
  if (!raw) {
    return emptyCart();
  }

  try {
    const parsed = JSON.parse(raw) as Partial<Cart>;
    if (!Array.isArray(parsed.items)) {
      return emptyCart();
    }

    const items = parsed.items
      .map((item) =>
        normalizeCartItem(item as Partial<CartItem> & Record<string, unknown>),
      )
      .filter((item): item is CartItem => item !== null);

    return {
      items,
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return emptyCart();
  }
}

export { CART_COOKIE, CART_MAX_AGE_SECONDS };
