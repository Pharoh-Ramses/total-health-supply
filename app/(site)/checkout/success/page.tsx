import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Payment received",
};

type CheckoutSuccessPageProps = {
  searchParams: Promise<{ paymentId?: string }>;
};

export default async function CheckoutSuccessPage({
  searchParams,
}: CheckoutSuccessPageProps) {
  const params = await searchParams;
  const paymentId = params.paymentId?.trim();

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <p className="font-display text-sm font-medium text-primary">
        Square sandbox POC
      </p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
        Payment received
      </h1>
      <p className="mt-2 text-sm text-ink-secondary">
        The sandbox charge completed. This POC does not create a Payload order
        yet — share the payment id with the owner to verify it in the Square
        Sandbox Dashboard.
      </p>

      {paymentId ? (
        <div className="mt-8 rounded-lg border border-border bg-surface px-5 py-4">
          <p className="font-display text-xs uppercase tracking-wide text-muted">
            Square payment id
          </p>
          <p className="mt-2 break-all font-mono text-sm text-ink">{paymentId}</p>
        </div>
      ) : null}

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/products"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Continue shopping
        </Link>
        <Link
          href="/cart"
          className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          View cart
        </Link>
      </div>
    </div>
  );
}
