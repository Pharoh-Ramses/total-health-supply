import type { Metadata } from "next";
import Link from "next/link";

import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: "Payment received",
  description: "Your Total Health Supply payment was received.",
  path: "/checkout/success",
  noIndex: true,
});

type CheckoutSuccessPageProps = {
  searchParams: Promise<{
    paymentId?: string;
    orderId?: string;
    orderNumber?: string;
  }>;
};

export default async function CheckoutSuccessPage({
  searchParams,
}: CheckoutSuccessPageProps) {
  const params = await searchParams;
  const paymentId = params.paymentId?.trim();
  const orderId = params.orderId?.trim();
  const orderNumber = params.orderNumber?.trim();

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <p className="font-display text-sm font-medium text-primary">Checkout</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
        Payment received
      </h1>
      <p className="mt-2 text-sm text-ink-secondary">
        {orderNumber
          ? `Order ${orderNumber} is saved to your account.`
          : "Your payment completed and the order was saved to your account."}{" "}
        A Subscribe &amp; Save line on the order records that choice. It does
        not start an automatic reorder. Set a schedule on{" "}
        <Link href="/account/auto-reorders" className="text-primary hover:text-primary-hover">
          automatic reorders
        </Link>.
      </p>

      <div className="mt-8 space-y-3">
        {orderNumber ? (
          <div className="rounded-lg border border-border bg-surface px-5 py-4">
            <p className="font-display text-xs uppercase tracking-wide text-muted">
              Order number
            </p>
            <p className="mt-2 font-display text-sm font-medium text-ink">
              {orderNumber}
            </p>
          </div>
        ) : null}

        {paymentId ? (
          <div className="rounded-lg border border-border bg-surface px-5 py-4">
            <p className="font-display text-xs uppercase tracking-wide text-muted">
              Square payment id
            </p>
            <p className="mt-2 break-all font-mono text-sm text-ink">
              {paymentId}
            </p>
          </div>
        ) : null}
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        {orderId ? (
          <Link
            href={`/account/orders/${orderId}`}
            className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
          >
            View order
          </Link>
        ) : (
          <Link
            href="/account/orders"
            className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
          >
            View orders
          </Link>
        )}
        <Link
          href="/products"
          className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
