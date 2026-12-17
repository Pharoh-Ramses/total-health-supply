import { ShippingNote } from "@/components/checkout/shipping-note";
import type { Metadata } from "next";
import Link from "next/link";

import {
  CartEditor,
  CheckoutLink,
  CartLineItemRow,
  ClearCartButton,
} from "@/components/cart/cart-line-item-row";
import { getCheckoutSummary } from "@/lib/cart/checkout";
import { PRESCRIPTION_ACCESS_HREF } from "@/lib/checkout/rx-reasons";
import { formatMoneyFromCents } from "@/lib/square/money";
import { getCart, getCartItemCount } from "@/lib/cart/store";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Cart",
  description: "Review items in your Total Health Supply cart before checkout.",
  path: "/cart",
  noIndex: true,
});

export default async function CartPage() {
  let cart;
  let summary;
  try {
    cart = await getCart();
    summary = await getCheckoutSummary(cart);
  } catch {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-16 sm:px-6">
        <h1 className="font-display text-3xl font-semibold text-ink">Cart</h1>
        <p className="mt-3 text-ink-secondary">
          We couldn’t load your cart or its prices. Please try again shortly or contact
          customer care.
        </p>
      </div>
    );
  }
  const pricingByKey = new Map(summary.items.map((item) => [item.key, item]));
  const itemCount = getCartItemCount(cart);

  const canCheckout =
    summary.missingPriceKeys.length === 0 && summary.subtotalCents > 0;
  const hasPrescription = summary.items.some((item) => item.prescription);

  if (cart.items.length === 0) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-16 text-center sm:px-6">
        <h1 className="font-display text-3xl font-semibold text-ink">
          Your cart is empty
        </h1>
        <p className="mt-3 text-pretty text-ink-secondary">
          Add products from the catalog, or reorder from your order history.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/products"
            className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
          >
            Browse products
          </Link>
          <Link
            href="/account/orders"
            className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
          >
            Buy again
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
      <h1 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
        Cart
        <span className="ml-3 align-middle font-display text-base font-normal tabular-nums text-ink-secondary">
          {itemCount} {itemCount === 1 ? "item" : "items"}
        </span>
      </h1>

      <CartEditor revision={cart.revision ?? 0}>
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-12">
        <div className="min-w-0">
          <ul className="divide-y divide-border border-y border-border">
            {cart.items.map((item) => (
              <CartLineItemRow
                key={item.key}
                item={item}
                pricing={pricingByKey.get(item.key)}
              />
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between">
            <Link
              href="/products"
              className="font-display text-sm font-medium text-primary hover:text-primary-hover"
            >
              Continue shopping
            </Link>
            <ClearCartButton />
          </div>
        </div>

        <aside className="rounded-xl border border-border bg-surface/60 p-5 lg:sticky lg:top-24">
          <h2 className="font-display text-base font-semibold text-ink">
            Order summary
          </h2>
          <dl className="mt-4 space-y-2 font-display text-sm tabular-nums">
            <div className="flex justify-between">
              <dt className="text-ink-secondary">
                {summary.missingPriceKeys.length ? "Priced items" : "Subtotal"}
              </dt>
              <dd className="font-semibold text-ink">
                {formatMoneyFromCents(summary.subtotalCents)}
              </dd>
            </div>
            {summary.companySavingsCents > 0 ? (
              <div className="flex justify-between text-accent">
                <dt>Company savings included</dt>
                <dd>{formatMoneyFromCents(summary.companySavingsCents)}</dd>
              </div>
            ) : null}
            {summary.subscribeSavingsCents > 0 ? (
              <div className="flex justify-between text-accent">
                <dt>Subscribe &amp; Save savings included</dt>
                <dd>{formatMoneyFromCents(summary.subscribeSavingsCents)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between">
              <dt className="text-ink-secondary">Shipping</dt>
              <dd className="text-ink-secondary">Quoted separately</dd>
            </div>
          </dl>
          <ShippingNote />
          {summary.hasSubscriptions && (
            <p className="mt-3 text-sm text-ink-secondary">
              Your discount is included. This order won’t start automatic deliveries.
            </p>
          )}
          {hasPrescription ? (
            <p className="mt-4 border-t border-border pt-4 text-sm leading-6 text-ink-secondary">
              Prescription products are paid by invoice and bank transfer, not
              by card. They need{" "}
              <Link
                href={PRESCRIPTION_ACCESS_HREF}
                className="font-medium text-primary underline-offset-4 hover:underline"
              >
                prescription access
              </Link>{" "}
              for the state you ship to. Checkout shows how you&apos;ll pay.
            </p>
          ) : null}
          {canCheckout ? (
            <CheckoutLink />
          ) : (
            <p className="mt-5 text-sm text-danger">
              {cart.items.some(item => item.needsQuantity)
                ? "Check the highlighted quantities before checking out."
                : "Remove items without a price before checking out."}
            </p>
          )}
        </aside>
      </div>
      </CartEditor>
    </div>
  );
}
