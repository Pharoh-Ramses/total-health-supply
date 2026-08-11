import type { Metadata } from "next";
import Link from "next/link";

import { SquareCardForm } from "@/components/checkout/square-card-form";
import { getCheckoutSummary } from "@/lib/cart/checkout";
import { getCart } from "@/lib/cart/store";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { formatMoneyFromCents } from "@/lib/square/money";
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

  const canCharge =
    squareReady &&
    summary.items.length > 0 &&
    summary.subtotalCents > 0 &&
    summary.missingPriceKeys.length === 0;

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <header className="mb-8">
        <p className="font-display text-sm font-medium text-primary">
          Square sandbox POC
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
          Checkout
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Pay by card with Square. Successful payments are saved to your account
          order history.
        </p>
      </header>

      <section className="mb-10 overflow-hidden rounded-lg border border-border bg-bg">
        <ul>
          {summary.items.map((item) => (
            <li
              key={item.key}
              className="flex flex-col gap-1 border-b border-border px-5 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold text-ink">
                  {item.title}
                </p>
                <p className="mt-1 font-display text-xs text-muted">
                  Qty {item.quantity}
                  {item.sku ? ` · SKU ${item.sku}` : ""}
                  {item.purchaseType === "subscribe" && item.frequencyLabel
                    ? ` · Subscribe & Save · ${item.frequencyLabel}`
                    : ""}
                </p>
                {item.discountPercent > 0 ? (
                  <p className="mt-1 font-display text-xs text-accent">
                    {item.discountPercent}% Subscribe &amp; Save discount applied
                  </p>
                ) : null}
              </div>
              <div className="text-right">
                <p className="font-display text-sm text-ink">
                  {formatMoneyFromCents(item.lineTotalCents)}
                </p>
                {item.discountPercent > 0 ? (
                  <p className="mt-1 font-display text-xs text-muted line-through">
                    {formatMoneyFromCents(item.unitListPriceCents * item.quantity)}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        <div className="space-y-2 border-t border-border bg-surface px-5 py-4">
          {summary.savingsCents > 0 ? (
            <div className="flex items-center justify-between">
              <p className="font-display text-sm text-ink-secondary">
                Subscribe &amp; Save discount
              </p>
              <p className="font-display text-sm font-medium text-accent">
                −{formatMoneyFromCents(summary.savingsCents)}
              </p>
            </div>
          ) : null}
          <div className="flex items-center justify-between">
            <p className="font-display text-sm font-medium text-ink">Subtotal</p>
            <p className="font-display text-base font-semibold text-ink">
              {formatMoneyFromCents(summary.subtotalCents)}
            </p>
          </div>
          {summary.hasSubscriptions ? (
            <p className="font-display text-xs text-ink-secondary">
              Recurring items ship on a scheduled delivery day so orders can be
              grouped. Manage them anytime under Account → Subscriptions.
            </p>
          ) : null}
        </div>
      </section>

      {summary.missingPriceKeys.length > 0 ? (
        <p className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
          Some cart items are missing prices and were excluded from the chargeable
          total. Remove them from the cart or fix catalog pricing before paying.
        </p>
      ) : null}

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
        />
      ) : (
        <p className="text-sm text-ink-secondary">
          Checkout cannot charge yet. Confirm every cart line has a price greater
          than zero.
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
  );
}
