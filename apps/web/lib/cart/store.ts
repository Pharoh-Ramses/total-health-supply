import { cookies } from "next/headers";

import {
  CART_COOKIE,
  CART_MAX_AGE_SECONDS,
  emptyCart,
  parseCart,
  serializeCart,
  type Cart,
} from "./types";

export async function getCart(): Promise<Cart> {
  const cookieStore = await cookies();
  return parseCart(cookieStore.get(CART_COOKIE)?.value);
}

export async function saveCart(cart: Cart): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(CART_COOKIE, serializeCart(cart), {
    httpOnly: true,
    maxAge: CART_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
  });
}

export async function clearCart(): Promise<void> {
  await saveCart(emptyCart());
}

export function getCartItemCount(cart: Cart): number {
  return cart.items.reduce((sum, item) => sum + item.quantity, 0);
}
