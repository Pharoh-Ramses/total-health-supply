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
};

export type Cart = {
  items: CartItem[];
  updatedAt: string;
};

export function buildCartItemKey(
  productId: string,
  variationWooCommerceId: number | null,
): string {
  return variationWooCommerceId
    ? `${productId}:${variationWooCommerceId}`
    : productId;
}

export function createCartItem(input: {
  productId: string;
  slug: string;
  title: string;
  sku?: string | null;
  variationWooCommerceId?: number | null;
  quantity: number;
}): CartItem {
  const variationWooCommerceId = input.variationWooCommerceId ?? null;

  return {
    key: buildCartItemKey(input.productId, variationWooCommerceId),
    productId: input.productId,
    slug: input.slug,
    title: input.title,
    sku: input.sku ?? null,
    variationWooCommerceId,
    quantity: Math.max(1, input.quantity),
  };
}

export function mergeCartItems(existing: CartItem[], incoming: CartItem[]): CartItem[] {
  const merged = new Map(existing.map((item) => [item.key, { ...item }]));

  for (const item of incoming) {
    const current = merged.get(item.key);
    if (current) {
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
      .filter(
        (item): item is CartItem =>
          typeof item === "object" &&
          item !== null &&
          typeof item.key === "string" &&
          typeof item.productId === "string" &&
          typeof item.slug === "string" &&
          typeof item.title === "string" &&
          typeof item.quantity === "number",
      )
      .map((item) => ({
        ...item,
        sku: item.sku ?? null,
        variationWooCommerceId: item.variationWooCommerceId ?? null,
        quantity: Math.max(1, item.quantity),
      }));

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

export function serializeCart(cart: Cart): string {
  return JSON.stringify({
    items: cart.items,
    updatedAt: new Date().toISOString(),
  });
}

export { CART_COOKIE, CART_MAX_AGE_SECONDS };
