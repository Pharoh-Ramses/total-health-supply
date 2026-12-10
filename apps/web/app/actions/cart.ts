"use server";

import { revalidatePath } from "next/cache";

import { getCustomerSession } from "@/lib/commerce/customer-session";
import { getCart, saveCart } from "@/lib/cart/store";
import { getProductsByIds } from "@/lib/catalog/queries";
import { shopperHasRxApproval } from "@/lib/catalog/rx-access";
import { isRxProduct, RX_ONLY_LABEL } from "@/lib/catalog/rx-price";
import {
  createCartItem,
  emptyCart,
  mergeCartItems,
  type CartItem,
} from "@/lib/cart/types";
import {
  getOrderDetailForReorder,
  getPurchaseForCustomer,
} from "@/lib/commerce/queries";
import type { PortalOrderLineItem, PortalPurchase } from "@/lib/commerce/types";

export type CartActionResult =
  | { ok: true; itemCount: number; added: number }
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

/** Whether `items` hold an Rx line the shopper may not order, which checkout would remove. */
async function refusesRx(items: CartItem[]): Promise<boolean> {
  const products = await getProductsByIds(items.map((item) => item.productId));
  return products.some(isRxProduct) && !(await shopperHasRxApproval());
}

async function addItemsToCart(items: CartItem[]): Promise<CartActionResult> {
  if (items.length === 0) {
    return { ok: false, error: "No items could be added to your cart." };
  }
  if (await refusesRx(items)) {
    return {
      ok: false,
      error: `${RX_ONLY_LABEL}. Your practice needs prescription access to order prescription products.`,
    };
  }

  const cart = await getCart();
  const nextItems = mergeCartItems(cart.items, items);
  await saveCart({ ...cart, items: nextItems });
  revalidatePath("/cart");
  revalidatePath("/account");

  const itemCount = nextItems.reduce((sum, item) => sum + item.quantity, 0);

  return {
    ok: true,
    itemCount,
    added: items.reduce((sum, item) => sum + item.quantity, 0),
  };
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
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    return { ok: false, error: "Enter a whole-number quantity from 1 to 999." };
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
    return { ok: false, error: "We could not match your account to order history." };
  }

  const purchase = await getPurchaseForCustomer(purchaseId);

  if (!purchase) {
    return { ok: false, error: "Purchase not found." };
  }

  const item = purchaseToCartItem(purchase);
  if (!item) {
    return {
      ok: false,
      error: "This item can no longer be reordered automatically. Open the product page to choose options.",
    };
  }

  return addItemsToCart([item]);
}

export async function reorderOrderAction(
  orderId: string,
): Promise<CartActionResult> {
  const session = await getCustomerSession();
  if (!session.matched) {
    return { ok: false, error: "We could not match your account to order history." };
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

  return addItemsToCart(items);
}

export async function updateCartItemQuantityAction(
  key: string,
  quantity: number,
): Promise<CartActionResult> {
  const cart = await getCart();
  const nextQuantity = Math.max(0, quantity);

  const items =
    nextQuantity === 0
      ? cart.items.filter((item) => item.key !== key)
      : cart.items.map((item) =>
          item.key === key ? { ...item, quantity: nextQuantity } : item,
        );

  await saveCart(items.length === 0 ? emptyCart() : { ...cart, items });
  revalidatePath("/cart");

  return {
    ok: true,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    added: 0,
  };
}

export async function removeCartItemAction(key: string): Promise<CartActionResult> {
  return updateCartItemQuantityAction(key, 0);
}

export async function clearCartAction(): Promise<CartActionResult> {
  await saveCart(emptyCart());
  revalidatePath("/cart");

  return { ok: true, itemCount: 0, added: 0 };
}
