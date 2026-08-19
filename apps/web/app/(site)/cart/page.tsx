import type { Metadata } from "next";
import Link from "next/link";

import {
  CartActions,
  CartLineItemRow,
} from "@/components/cart/cart-line-item-row";
import { getCart, getCartItemCount } from "@/lib/cart/store";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Cart",
  description: "Review items in your Total Health Supply cart before checkout.",
  path: "/cart",
  noIndex: true,
});

export default async function CartPage() {
  const cart = await getCart();
  const itemCount = getCartItemCount(cart);

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <header className="mb-8">
        <h1 className="font-display text-3xl font-semibold text-ink">Your cart</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          {itemCount > 0
            ? `${itemCount} ${itemCount === 1 ? "item" : "items"} ready to order.`
            : "Your cart is empty. Browse the catalog or reorder from your account."}
        </p>
      </header>

      {cart.items.length > 0 ? (
        <>
          <div className="overflow-hidden rounded-lg border border-border bg-bg">
            <ul>
              {cart.items.map((item) => (
                <CartLineItemRow key={item.key} item={item} />
              ))}
            </ul>
          </div>
          <div className="mt-6">
            <CartActions itemCount={itemCount} />
          </div>
        </>
      ) : (
        <div className="rounded-lg border border-border bg-surface px-6 py-10 text-center">
          <p className="font-display text-sm text-ink-secondary">
            Add products from the catalog or use buy again from your order history.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/products"
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
            >
              Browse catalog
            </Link>
            <Link
              href="/account"
              className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              View account
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
