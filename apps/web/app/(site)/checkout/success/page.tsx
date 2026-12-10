import type { Metadata } from "next";
import Link from "next/link";

import { BankTransfer, formatDueDay } from "@/components/checkout/bank-transfer";
import { getCart } from "@/lib/cart/store";
import { getAccountOrder, type AccountOrder } from "@/lib/commerce/account";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { formatPrice } from "@/lib/utils";

export const metadata: Metadata = buildPageMetadata({
  title: "Order received",
  description: "Your Total Health Supply order was received.",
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
  const order = orderId
    ? await getAccountOrder(orderId).catch(() => null)
    : null;
  const leftInCart = (await getCart()).items.length;
  if (order?.bankTransfer) {
    return <InvoicePlaced order={order} leftInCart={leftInCart} />;
  }
  const subscribed = order?.lineItems.some(
    (line) => line.purchaseType === "subscribe",
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <p className="font-display text-sm font-medium text-primary">Checkout</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
        Payment received
      </h1>
      <p className="mt-2 text-sm text-ink-secondary">
        {orderNumber
          ? `Order ${orderNumber} is saved to your account.`
          : "Your payment completed and the order was saved to your account."}
        {subscribed ? (
          <>
            {" "}
            A Subscribe &amp; Save line on the order records that choice. It
            does not start an automatic reorder. Set a schedule on{" "}
            <Link href="/account/auto-reorders" className="text-primary hover:text-primary-hover">
              automatic reorders
            </Link>
            .
          </>
        ) : null}
      </p>

      {leftInCart > 0 ? (
        <div className="mt-6 rounded-lg border border-warning-ink/25 bg-warning-bg p-4 text-sm leading-6 text-ink">
          {leftInCart === 1
            ? "1 product was not part of this order and is still in your cart."
            : `${leftInCart} products were not part of this order and are still in your cart.`}{" "}
          <Link href="/cart" className="font-medium text-primary hover:text-primary-hover">
            See why in your cart
          </Link>
          .
        </div>
      ) : null}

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

const primaryLink =
  "inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover";
const secondaryLink =
  "inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface";

function InvoicePlaced({
  order,
  leftInCart,
}: {
  order: AccountOrder;
  leftInCart: number;
}) {
  const email = order.billing.email ?? order.placedBy.email;
  const terms = order.paymentTerms;
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <p className="font-display text-sm font-medium text-primary">Checkout</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
        Order placed
      </h1>
      <p className="mt-2 text-sm leading-6 text-ink-secondary">
        Order {order.orderNumber} is saved to your account. Nothing was charged
        to a card. We emailed invoice {order.invoice.number} to {email}.
        {terms
          ? " Your order is being prepared for shipment now on Net " +
            terms.netDays +
            " terms."
          : ""}
      </p>

      {leftInCart > 0 ? (
        <div className="mt-6 rounded-lg border border-warning-ink/25 bg-warning-bg p-4 text-sm leading-6 text-ink">
          {leftInCart === 1
            ? "1 product was not part of this order and is still in your cart."
            : `${leftInCart} products were not part of this order and are still in your cart.`}{" "}
          <Link
            href="/cart"
            className="font-medium text-primary hover:text-primary-hover"
          >
            See why in your cart
          </Link>
          .
        </div>
      ) : null}

      <dl className="mt-8 grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3">
        {[
          { label: "Invoice", value: order.invoice.number },
          { label: "Total due", value: formatPrice(order.total) },
          {
            label: "Due",
            value: terms
              ? `${formatDueDay(terms.dueDay)} (Net ${terms.netDays})`
              : "On receipt",
          },
        ].map((item) => (
          <div key={item.label} className="bg-surface px-5 py-4">
            <dt className="font-display text-xs uppercase tracking-wide text-muted">
              {item.label}
            </dt>
            <dd className="mt-2 font-display text-sm font-medium text-ink">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>

      <section className="mt-6 rounded-lg border border-primary/20 bg-primary-subtle p-5">
        <h2 className="font-display text-base font-semibold text-ink">
          Pay by bank transfer
        </h2>
        <div className="mt-2">
          <BankTransfer
            invoiceNumber={order.invoice.number}
            instructions={order.bankTransfer?.instructions ?? null}
            paymentTerms={terms}
          />
        </div>
      </section>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href={`/account/orders/${order._id}/invoice`}
          className={primaryLink}
        >
          View invoice
        </Link>
        <Link href={`/account/orders/${order._id}`} className={secondaryLink}>
          View order
        </Link>
        <Link href="/products" className={secondaryLink}>
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
