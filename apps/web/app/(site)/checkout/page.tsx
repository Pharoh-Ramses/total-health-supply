import type { Metadata } from "next";
import Link from "next/link";

import { CheckoutOrderSummary } from "@/components/checkout/checkout-order-summary";
import { SquareCardForm } from "@/components/checkout/square-card-form";
import { getCheckoutSummary } from "@/lib/cart/checkout";
import { getCart } from "@/lib/cart/store";
import {
  addressFromPortal,
  checkoutAddressesEqual,
  hasStreetAddress,
} from "@/lib/checkout/address";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { getSquarePublicConfig, isSquareConfigured } from "@/lib/square/config";

export const metadata: Metadata = buildPageMetadata({
  title: "Checkout",
  description: "Complete your Total Health Supply order securely.",
  path: "/checkout",
  noIndex: true,
});

export default async function CheckoutPage() {
  const cart = await getCart();
  const squareConfig = getSquarePublicConfig();
  const squareReady = isSquareConfigured() && squareConfig !== null;

  if (cart.items.length === 0) {
    return (
      <div className="mx-auto w-full max-w-3xl px-6 py-12">
        <h1 className="font-display text-3xl font-semibold text-ink">Checkout</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Your cart is empty. Add products before checking out.
        </p>
        <Link
          href="/products"
          className="mt-6 inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Browse catalog
        </Link>
      </div>
    );
  }

  let summary;
  try {
    summary = await getCheckoutSummary(cart);
  } catch {
    return (
      <div className="mx-auto w-full max-w-3xl px-6 py-12">
        <h1 className="font-display text-3xl font-semibold text-ink">Checkout</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          We could not price your cart. Confirm the catalog database is available,
          then try again.
        </p>
        <Link
          href="/cart"
          className="mt-6 inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          Back to cart
        </Link>
      </div>
    );
  }

  const session = await getCustomerSession();
  const customer = session.matched ? session.customer : null;
  const nameFallback = {
    firstName: customer?.firstName ?? "",
    lastName: customer?.lastName ?? "",
  };
  const savedShipping = addressFromPortal(customer?.shipping, nameFallback);
  const savedBilling = addressFromPortal(customer?.billing, nameFallback);
  const initialShipping = hasStreetAddress(savedShipping)
    ? savedShipping
    : savedBilling;
  const initialBilling = hasStreetAddress(savedBilling)
    ? savedBilling
    : initialShipping;
  const billingSameAsShipping =
    !hasStreetAddress(initialBilling) ||
    checkoutAddressesEqual(initialShipping, initialBilling);
  const initialEmail = session.email ?? customer?.email ?? "";

  const canCharge =
    squareReady &&
    summary.items.length > 0 &&
    summary.subtotalCents > 0 &&
    summary.missingPriceKeys.length === 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-12">
      <header className="mb-8 max-w-2xl">
        <h1 className="font-display text-3xl font-semibold text-balance text-ink">
          Checkout
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Enter shipping details, then pay by card. Successful payments are saved
          to your account order history.
        </p>
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <aside className="order-1 lg:order-2 lg:sticky lg:top-28">
          <CheckoutOrderSummary summary={summary} />
          {summary.missingPriceKeys.length > 0 ? (
            <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
              Some cart items are missing prices and were excluded from the
              chargeable total. Remove them from the cart or fix catalog pricing
              before paying.
            </p>
          ) : null}
        </aside>

        <div className="order-2 min-w-0 lg:order-1">
          {!squareConfig || !squareReady ? (
            <div className="rounded-lg border border-border bg-surface px-5 py-6">
              <h2 className="font-display text-lg font-semibold text-ink">
                Add Square credentials
              </h2>
              <p className="mt-2 text-sm text-ink-secondary">
                Set these in <code className="font-mono text-xs">.env.local</code>,
                then restart the app:
              </p>
              <ul className="mt-4 space-y-1 font-mono text-xs text-ink-secondary">
                <li>NEXT_PUBLIC_SQUARE_APPLICATION_ID</li>
                <li>NEXT_PUBLIC_SQUARE_LOCATION_ID</li>
                <li>SQUARE_ACCESS_TOKEN</li>
                <li>SQUARE_ENVIRONMENT=sandbox</li>
              </ul>
              <p className="mt-4 text-sm text-ink-secondary">
                Use Sandbox values from the Square Developer Console → your app →
                Credentials / Locations.
              </p>
            </div>
          ) : canCharge ? (
            <SquareCardForm
              applicationId={squareConfig.applicationId}
              locationId={squareConfig.locationId}
              environment={squareConfig.environment}
              webPaymentsSdkUrl={squareConfig.webPaymentsSdkUrl}
              amount={summary.amount}
              currency={summary.currency}
              requireSubscribeTerms={summary.hasSubscriptions}
              initialEmail={initialEmail}
              initialShipping={initialShipping}
              initialBilling={initialBilling}
              billingSameAsShipping={billingSameAsShipping}
            />
          ) : (
            <p className="text-sm text-ink-secondary">
              Checkout cannot charge yet. Confirm every cart line has a price
              greater than zero.
            </p>
          )}

          <div className="mt-8">
            <Link
              href="/cart"
              className="font-display text-sm font-medium text-primary hover:text-primary-hover"
            >
              Back to cart
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
