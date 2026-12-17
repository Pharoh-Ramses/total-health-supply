import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

import { storefrontCommand } from "@/lib/convex/command";
import {
  CART_COOKIE,
  CART_MAX_AGE_SECONDS,
  emptyCart,
  parseCart,
  type Cart,
} from "./types";

function cartId(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function isToken(value: string | undefined): value is string {
  return !!value && /^[a-f0-9]{64}$/.test(value);
}

export async function cartBadgeCount() {
  const jar = await cookies();
  const token = jar.get(CART_COOKIE)?.value;
  if (!isToken(token)) return getCartItemCount(parseCart(token));
  const count = jar.get("ths-cart-count")?.value;
  return count && /^\d{1,8}$/.test(count) ? Number(count) : 0;
}

export async function getCart(): Promise<Cart> {
  const token = (await cookies()).get(CART_COOKIE)?.value;
  if (!isToken(token)) return parseCart(token);

  const cart = await storefrontCommand("cart.read", { id: cartId(token) });
  if (!cart) return emptyCart();
  return { ...cart, updatedAt: new Date(cart.revision).toISOString() };
}

export async function saveCart(cart: Cart): Promise<number> {
  const jar = await cookies();
  const previous = jar.get(CART_COOKIE)?.value;
  const token =
    isToken(previous) && cart.revision
      ? previous
      : randomBytes(32).toString("hex");
  const saved = await storefrontCommand("cart.write", {
    id: cartId(token),
    items: cart.items,
    revision: cart.revision ?? 0,
  });
  if (!saved) throw new Error("Cart changed during this update");

  const options = {
    maxAge: CART_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax" as const,
    secure: process.env.NEXT_PUBLIC_SHOP_URL?.startsWith("https://"),
  };
  jar.set(CART_COOKIE, token, { ...options, httpOnly: true });
  jar.set("ths-cart-count", String(saved.count), options);
  return saved.count;
}

export async function removeCartItems(
  keys: ReadonlyArray<string>,
): Promise<void> {
  const cart = await getCart();
  await saveCart({
    ...cart,
    items: cart.items.filter((item) => !keys.includes(item.key)),
  });
}

export function getCartItemCount(cart: Cart): number {
  return cart.items.reduce(
    (sum, item) => sum + (item.needsQuantity ? 0 : item.quantity),
    0,
  );
}
