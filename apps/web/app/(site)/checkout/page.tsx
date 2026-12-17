import { createHash } from "node:crypto";
import type { Metadata } from "next";
import { ZoneLink } from "@/components/zone-link";

import { CheckoutForm } from "@/components/checkout/checkout-form";
import { CheckoutOrderSummary } from "@/components/checkout/checkout-order-summary";
import { getCart } from "@/lib/cart/store";
import {
  addressFromPortal,
  checkoutAddressesEqual,
  hasStreetAddress,
} from "@/lib/checkout/address";
import { loadCheckout } from "@/lib/checkout/plan";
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
  const cart = await getCart().catch(() => null);
  if (!cart) {
    return (
      <div role="alert" className="mx-auto max-w-xl px-4 py-12">
        We couldn’t load your cart. <ZoneLink href="/cart" className="text-primary underline">Return to your cart</ZoneLink> and try again.
      </div>
    );
  }
  const squareConfig = getSquarePublicConfig();
  const squareReady = isSquareConfigured() && squareConfig !== null;

  if (cart.items.some(item => item.needsQuantity)) {
    return (
      <p role="alert" className="mx-auto max-w-xl px-6 py-12">
        Check the highlighted quantities in <ZoneLink href="/cart" className="text-primary underline">your cart</ZoneLink> before checking out.
      </p>
    );
  }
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

  let summary;
  let view;
  try {
    ({ summary, view } = await loadCheckout(cart, initialShipping.state));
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

  let savedCards: SavedCard[] = [];
  let cardsUnavailable = false;
  if (squareReady && session.clerkUserId) {
    try {
      savedCards = await listShopperCards(session.clerkUserId);
    } catch {
      cardsUnavailable = true;
    }
  }
  const initialBilling = hasStreetAddress(savedBilling)
    ? savedBilling
    : initialShipping;
  const billingSameAsShipping =
    !hasStreetAddress(initialBilling) ||
    checkoutAddressesEqual(initialShipping, initialBilling);
  const initialEmail = session.email ?? customer?.email ?? "";

  const canCheckout =
    summary.items.length > 0 &&
    summary.subtotalCents > 0 &&
    summary.missingPriceKeys.length === 0;
  const square = squareReady ? squareConfig : null;

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-12">
      <header className="mb-8 max-w-2xl">
        <h1 className="font-display text-3xl font-semibold text-balance text-ink">
          Checkout
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Review the items, shipping details and available payment options.
        </p>
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        {canCheckout && (square || view.method !== "card") ? (
          <CheckoutForm
            savedCards={savedCards}
            cardsUnavailable={cardsUnavailable}
            checkoutKey={createHash("sha256")
              .update(
                JSON.stringify([initialEmail, cart.updatedAt, cart.items]),
              )
              .digest("hex")}
            applicationId={square?.applicationId ?? ""}
            locationId={square?.locationId ?? ""}
            environment={square?.environment ?? "sandbox"}
            webPaymentsSdkUrl={square?.webPaymentsSdkUrl ?? ""}
            initialView={view}
            initialEmail={initialEmail}
            initialShipping={initialShipping}
            initialBilling={initialBilling}
            billingSameAsShipping={billingSameAsShipping}
          />
        ) : (
          <>
            <aside className="order-1 lg:order-2 lg:sticky lg:top-24">
              <CheckoutOrderSummary view={view} />
            </aside>
            <div className="order-2 min-w-0 lg:order-1">
              {canCheckout ? (
                <div className="rounded-lg border border-border bg-surface px-5 py-6">
                  <h2 className="font-display text-lg font-semibold text-ink">
                    Card payments are temporarily unavailable
                  </h2>
                  <p className="mt-2 text-sm text-ink-secondary">
                    Please try again shortly or{" "}
                    <ZoneLink
                      href="/contact"
                      className="text-primary underline"
                    >
                      contact customer care
                    </ZoneLink>{" "}
                    for help placing your order.
                  </p>
                </div>
              ) : (
                <p className="rounded-md border border-warning-ink/25 bg-warning-bg px-4 py-3 text-sm text-ink">
                  Some cart items are missing prices, so checkout can&apos;t
                  take this order yet. Remove them from the cart or contact
                  customer care.
                </p>
              )}
            </div>
          </>
        )}
        <div className="order-3 lg:col-start-1">
          <ZoneLink
            href="/cart"
            className="font-display text-sm font-medium text-primary hover:text-primary-hover"
          >
            Back to cart
          </ZoneLink>
        </div>
      </div>
    </div>
  );
}
