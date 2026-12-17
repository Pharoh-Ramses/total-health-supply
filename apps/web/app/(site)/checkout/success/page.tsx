import type { Metadata } from "next";
import Link from "next/link";
import { ZoneLink } from "@/components/zone-link";

import {
  BankTransfer,
  formatDueDay,
} from "@/components/checkout/bank-transfer";
import { getCart } from "@/lib/cart/store";
import { getAccountOrder, type AccountOrder } from "@/lib/commerce/account";
import { buildPageMetadata } from "@/lib/seo/metadata";
import { formatPrice } from "@/lib/utils";

export const metadata: Metadata = buildPageMetadata({
  title: "Order status",
  description: "Review your Total Health Supply order status.",
  path: "/checkout/success",
  noIndex: true,
});

type CheckoutSuccessPageProps = {
  searchParams: Promise<{ orderId?: string | string[] }>;
};

export default async function CheckoutSuccessPage({
  searchParams,
}: CheckoutSuccessPageProps) {
  const { orderId } = await searchParams;
  const order =
    typeof orderId === "string"
      ? await getAccountOrder(orderId.trim()).catch(() => null)
      : null;
  if (
    !order ||
    ["cancelled", "refunded", "failed"].includes(order.status) ||
    (!order.paid && !order.bankTransfer)
  ) {
    return (
      <div className="mx-auto w-full max-w-3xl px-6 py-12">
        <h1 className="font-display text-3xl font-semibold">
          Check your order status
        </h1>
        <p className="mt-3 text-sm leading-6">
          We couldn’t confirm a payment here. Check your orders before trying
          again. If you submitted payment and don’t see the order, contact
          customer care before paying again.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/account/orders" className={primaryLink}>
            View orders
          </Link>
          <ZoneLink href="/contact" className={secondaryLink}>
            Contact customer care
          </ZoneLink>
        </div>
      </div>
    );
  }
  const leftInCart = await getCart().then(
    (cart) => cart.items.length,
    () => 0,
  );
  if (!order.paid && order.bankTransfer) {
    return <InvoicePlaced order={order} leftInCart={leftInCart} />;
  }
  const subscribed = order.lineItems.some(
    (line) => line.purchaseType === "subscribe",
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <p className="font-display text-sm font-medium text-primary">Checkout</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
        Payment received
      </h1>
      <p className="mt-2 text-sm text-ink-secondary">
        Order {order.orderNumber} is saved to your account.
        {subscribed ? (
          <>
            {" "}
            A Subscribe &amp; Save line on the order records that choice. It
            does not start an automatic reorder. Check your scheduling options
            under{" "}
            <Link
              href="/account/auto-reorders"
              className="text-primary hover:text-primary-hover"
            >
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
          <Link
            href="/cart"
            className="font-medium text-primary hover:text-primary-hover"
          >
            See why in your cart
          </Link>
          .
        </div>
      ) : null}

      <div className="mt-8 flex flex-wrap gap-3">
        <Link href={`/account/orders/${order._id}`} className={primaryLink}>
          View order
        </Link>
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
  const terms = order.paymentTerms;
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <p className="font-display text-sm font-medium text-primary">Checkout</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink">
        Order placed
      </h1>
      <p className="mt-2 text-sm leading-6 text-ink-secondary">
        Order {order.orderNumber} is saved to your account. Nothing was charged
        to a card. You can view invoice {order.invoice.number} below.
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
