"use server";

import { revalidatePath } from "next/cache";

import { getCustomerSession } from "@/lib/commerce/customer-session";
import { QUANTITY_ERROR, validQuantity } from "@/lib/cart/quantity";
import { getCart, saveCart } from "@/lib/cart/store";
import { currentCartProducts, resolveUnitListPrice } from "@/lib/cart/products";
import { shopperHasRxApproval } from "@/lib/catalog/rx-access";
import { isRxProduct, RX_ONLY_LABEL } from "@/lib/catalog/rx-price";
import {
  createCartItem,
  mergeCartItems,
  type CartItem,
} from "@/lib/cart/types";
import {
  getOrderDetailForReorder,
  getPurchaseForCustomer,
} from "@/lib/commerce/queries";
import type { PortalOrderLineItem, PortalPurchase } from "@/lib/commerce/types";

export type CartActionResult =
  | { ok: true; itemCount: number; added: number; skipped?: number }
  | { ok: false; error: string };

function lineItemToCartItem(line: PortalOrderLineItem): CartItem | null {
  if (!line.canReorder || !line.productId || !line.productSlug) {
    return null;
  }

  return createCartItem({
    productId: line.productId,
    slug: line.productSlug,
    title: line.name,
    sku: line.sku,
    variationWooCommerceId: line.variationWooCommerceId,
    quantity: line.quantity,
  });
}

function purchaseToCartItem(purchase: PortalPurchase): CartItem | null {
  if (!purchase.canReorder || !purchase.productId || !purchase.productSlug) {
    return null;
  }

  return createCartItem({
    productId: purchase.productId,
    slug: purchase.productSlug,
    title: purchase.name,
    sku: purchase.sku,
    variationWooCommerceId: purchase.variationWooCommerceId,
    quantity: purchase.quantity,
  });
}

async function changeCart(
  edit: (items: CartItem[]) => CartItem[] | string,
  added = 0,
  expectedRevision?: number,
): Promise<CartActionResult> {
  try {
    const cart = await getCart();
    if (
      expectedRevision !== undefined &&
      (cart.revision ?? 0) !== expectedRevision
    ) {
      return {
        ok: false,
        error:
          "Your cart changed in another tab. Refresh to see the latest items before editing.",
      };
    }
    const items = edit(cart.items);
    if (typeof items === "string") return { ok: false, error: items };
    if (items.some((item) => !validQuantity(item.quantity))) {
      return {
        ok: false,
        error:
          "Your cart can hold up to 999 units of each item. Check the quantity already in your cart.",
      };
    }
    const itemCount = await saveCart({ ...cart, items });
    revalidatePath("/cart");
    if (added) revalidatePath("/account");
    return { ok: true, itemCount, added };
  } catch {
    return {
      ok: false,
      error:
        "We couldn’t confirm this change. Refresh your cart and check the quantities before trying again.",
    };
  }
}

async function addItemsToCart(items: CartItem[]): Promise<CartActionResult> {
  if (items.length === 0) {
    return { ok: false, error: "No items could be added to your cart." };
  }
  if (items.some((item) => !validQuantity(item.quantity))) {
    return { ok: false, error: QUANTITY_ERROR };
  }
  const products = await currentCartProducts(items);
  if (
    Array.from(products.values()).some(isRxProduct) &&
    !(await shopperHasRxApproval())
  ) {
    return {
      ok: false,
      error: `${RX_ONLY_LABEL}. Your practice needs prescription access to order prescription products.`,
    };
  }

  const confirmed: CartItem[] = [];
  for (const item of items) {
    const product = products.get(item.productId);
    const price = resolveUnitListPrice(item, product);
    if (!product || price == null || !Number.isFinite(price) || price <= 0) {
      return {
        ok: false,
        error:
          "We couldn’t confirm the current price for this selection. Refresh the page or contact customer care. Your cart hasn’t changed.",
      };
    }
    const variation =
      item.variationWooCommerceId === null
        ? null
        : product.variations.find(
            (entry) => entry.wooCommerceId === item.variationWooCommerceId,
          );
    confirmed.push({
      ...item,
      title: product.title,
      slug: product.slug,
      sku: variation?.sku ?? product.sku,
    });
  }
  return changeCart(
    (current) => mergeCartItems(current, confirmed),
    items.reduce((sum, item) => sum + item.quantity, 0),
  );
}

export async function addToCartAction(input: {
  productId: string;
  slug: string;
  title: string;
  sku?: string | null;
  variationWooCommerceId?: number | null;
  quantity?: number;
  purchaseType?: "one_time" | "subscribe";
  subscriptionFrequency?: "weekly" | "biweekly" | "monthly" | null;
}): Promise<CartActionResult> {
  const quantity = input.quantity ?? 1;
  if (!validQuantity(quantity)) {
    return { ok: false, error: QUANTITY_ERROR };
  }
  const item = createCartItem({
    productId: input.productId,
    slug: input.slug,
    title: input.title,
    sku: input.sku,
    variationWooCommerceId: input.variationWooCommerceId,
    quantity,
    purchaseType: input.purchaseType,
    subscriptionFrequency: input.subscriptionFrequency,
  });

  return addItemsToCart([item]);
}

export async function reorderPurchaseAction(
  purchaseId: string,
): Promise<CartActionResult> {
  const session = await getCustomerSession();
  if (!session.matched) {
    return {
      ok: false,
      error: "We could not match your account to order history.",
    };
  }

  const purchase = await getPurchaseForCustomer(purchaseId);

  if (!purchase) {
    return { ok: false, error: "Purchase not found." };
  }

  const item = purchaseToCartItem(purchase);
  if (!item) {
    return {
      ok: false,
      error:
        "This item can no longer be reordered automatically. Open the product page to choose options.",
    };
  }

  return addItemsToCart([item]);
}

export async function reorderOrderAction(
  orderId: string,
): Promise<CartActionResult> {
  const session = await getCustomerSession();
  if (!session.matched) {
    return {
      ok: false,
      error: "We could not match your account to order history.",
    };
  }

  const order = await getOrderDetailForReorder(orderId);

  if (!order) {
    return { ok: false, error: "Order not found." };
  }

  const items = order.lineItems
    .map(lineItemToCartItem)
    .filter((item): item is CartItem => item !== null);

  if (items.length === 0) {
    return {
      ok: false,
      error: "None of the items on this order can be reordered automatically.",
    };
  }

  const result = await addItemsToCart(items);
  const skipped = order.lineItems.length - items.length;
  return result.ok && skipped ? { ...result, skipped } : result;
}

export async function updateCartItemQuantityAction(
  key: string,
  quantity: number,
  revision?: number,
): Promise<CartActionResult> {
  if (!validQuantity(quantity)) return { ok: false, error: QUANTITY_ERROR };
  return changeCart(
    (items) => {
      if (!items.some((item) => item.key === key))
        return "This item is no longer in your cart. Refresh to see the latest items.";
      return items.map((item) =>
        item.key === key ? { ...item, quantity, needsQuantity: false } : item,
      );
    },
    0,
    revision,
  );
}

export async function removeCartItemAction(
  key: string,
  revision?: number,
): Promise<CartActionResult> {
  return changeCart(
    (items) => items.filter((item) => item.key !== key),
    0,
    revision,
  );
}

export async function clearCartAction(
  revision?: number,
): Promise<CartActionResult> {
  return changeCart(() => [], 0, revision);
}
