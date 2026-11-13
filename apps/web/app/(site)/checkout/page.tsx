import { createHash } from "node:crypto";
import type { Metadata } from "next";
import { ZoneLink } from "@/components/zone-link";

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
import { listShopperCards } from "@/lib/square/shopper-cards";
import type { SavedCard } from "@/lib/square/cards";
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
        <h1 className="font-display text-3xl font-semibold text-ink">
          Checkout
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Your cart is empty. Add products before checking out.
        </p>
        <ZoneLink
          href="/products"
          className="mt-6 inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Browse catalog
        </ZoneLink>
      </div>
    );
  }

  let summary;
  try {
    summary = await getCheckoutSummary(cart);
  } catch {
    return (
      <div className="mx-auto w-full max-w-3xl px-6 py-12">
        <h1 className="font-display text-3xl font-semibold text-ink">
          Checkout
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">
          We could not price your cart. Please try again shortly or contact
          customer care.
        </p>
        <ZoneLink
          href="/cart"
          className="mt-6 inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          Back to cart
        </ZoneLink>
      </div>
    );
  }

  const session = await getCustomerSession();
  let savedCards: SavedCard[] = [];
  let cardsUnavailable = false;
  if (squareReady && session.clerkUserId) {
    try {
      savedCards = await listShopperCards(session.clerkUserId);
    } catch {
      cardsUnavailable = true;
    }
  }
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
          Enter shipping details, then pay by card. Successful payments are
          saved to your account order history.
        </p>
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <aside className="order-1 lg:order-2 lg:sticky lg:top-24">
          <CheckoutOrderSummary summary={summary} />
          {summary.missingPriceKeys.length > 0 ? (
            <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
              Some cart items are missing prices and were excluded from the
              chargeable total. Remove them from the cart or contact customer
              care before paying.
            </p>
          ) : null}
        </aside>

        <div className="order-2 min-w-0 lg:order-1">
          {!squareConfig || !squareReady ? (
            <div className="rounded-lg border border-border bg-surface px-5 py-6">
              <h2 className="font-display text-lg font-semibold text-ink">
                Card payments are temporarily unavailable
              </h2>
              <p className="mt-2 text-sm text-ink-secondary">
                Please try again shortly or{" "}
                <ZoneLink href="/contact" className="text-primary underline">
                  contact customer care
                </ZoneLink>{" "}
                for help placing your order.
              </p>
            </div>
          ) : canCharge ? (
            <SquareCardForm
              savedCards={savedCards}
              cardsUnavailable={cardsUnavailable}
              checkoutKey={createHash("sha256")
                .update(
                  JSON.stringify([initialEmail, cart.updatedAt, cart.items]),
                )
                .digest("hex")}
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
            <ZoneLink
              href="/cart"
              className="font-display text-sm font-medium text-primary hover:text-primary-hover"
            >
              Back to cart
            </ZoneLink>
          </div>
        </div>
      </div>
    </div>
  );
}
