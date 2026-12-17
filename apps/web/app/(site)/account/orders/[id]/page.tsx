import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PortalFrame } from "@/components/account/portal-frame";
import { OrderNote } from "@/components/account/order-note";
import { OrderSourceBadge } from "@/components/account/order-source-badge";
import { OrderStatusBadge } from "@/components/account/order-status-badge";
import { ReorderButton } from "@/components/account/reorder-button";
import { ZoneLink } from "@/components/zone-link";
import { ShipmentTracking } from "@/components/account/shipment-tracking";
import { BankTransfer, formatDueDay } from "@/components/checkout/bank-transfer";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { formatAddress, formatOrderDate } from "@/lib/commerce/format";
import { formatSubscriptionFrequency } from "@/lib/cart/subscribe";
import { mapPortalOrderDetail } from "@/lib/commerce/queries";
import { getAccountOrder } from "@/lib/commerce/account";
import { formatPrice } from "@/lib/utils";

type OrderDetailPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: OrderDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Order ${id.slice(0, 8)}`,
  };
}

export default async function OrderDetailPage({
  params,
}: OrderDetailPageProps) {
  const { id } = await params;
  const session = await getCustomerSession();

  if (!session.matched) {
    notFound();
  }

  const accountOrder = await getAccountOrder(id);
  if (!accountOrder) notFound();
  const order = mapPortalOrderDetail(accountOrder);

  const reorderableCount = order.lineItems.filter(
    (line) => line.canReorder,
  ).length;
  const billingLines = formatAddress(order.billing);
  const shippingLines = formatAddress(order.shipping);

  return (
    <PortalFrame
      title={`Order ${order.orderNumber ?? order.id.slice(0, 8)}`}
      description={`Placed ${formatOrderDate(order.dateCreated)}`}
      personal
    >
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Link
          href={`/account/orders/${id}/invoice`}
          className="inline-flex min-h-11 items-center rounded-lg border border-border bg-bg px-4 py-2 text-sm font-semibold text-primary hover:bg-surface"
        >
          Print invoice
        </Link>
        <OrderStatusBadge status={order.status} />
        <OrderSourceBadge order={order} />
        {reorderableCount > 0 ? (
          <ReorderButton
            kind="order"
            id={order.id}
            label="Reorder all available items"
            size="md"
          />
        ) : null}
        <Link
          href="/account/orders"
          className="font-display text-sm font-medium text-primary hover:underline"
        >
          Back to orders
        </Link>
      </div>

      <p className="mb-5 text-xs text-ink-secondary">
        Placed by{" "}
        {accountOrder.placedBy.isMe ? "you" : accountOrder.placedBy.name}
      </p>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <section id="items" className="scroll-mt-28 overflow-hidden rounded-xl border border-border bg-bg">
          <div className="border-b border-border bg-surface px-5 py-3">
            <h2 className="font-display text-sm font-semibold text-ink">
              Items
            </h2>
            <p className="mt-1 text-xs leading-5 text-ink-secondary">
              Buy again adds the original quantities to your cart as a one-time purchase.
              Check current pack sizes, prices and quantities before checkout.
            </p>
          </div>
          <ul className="divide-y divide-border">
            {order.lineItems.map((line, index) => (
              <li
                key={line.id}
                className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0">
                  {line.productSlug ? (
                    <Link
                      href={`/products/${line.productSlug}`}
                      className="font-display text-sm font-semibold text-ink hover:text-primary"
                    >
                      {line.name}
                    </Link>
                  ) : (
                    <p className="font-display text-sm font-semibold text-ink">
                      {line.name}
                    </p>
                  )}
                  {line.sku ? (
                    <p className="mt-1 font-display text-xs text-muted">
                      SKU {line.sku}
                    </p>
                  ) : null}
                  <p className="mt-2 font-display text-xs text-muted">
                    Qty {line.quantity}
                    {line.purchaseType === "subscribe"
                      ? ` · Subscribe & Save${
                          line.subscriptionFrequency
                            ? ` · ${formatSubscriptionFrequency(line.subscriptionFrequency)}`
                            : ""
                        }`
                      : line.purchaseType === "one_time"
                        ? " · One-time purchase"
                        : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                  <p className="font-display text-sm font-semibold text-ink">
                    {formatPrice(line.total ?? line.price)}
                  </p>
                  {line.canReorder ? (
                    <ReorderButton kind="purchase" id={`${order.id}:${index}`} label="Buy again" />
                  ) : line.productSlug ? (
                    <Link
                      href={`/products/${line.productSlug}`}
                      className="font-display text-xs font-medium text-primary hover:underline"
                    >
                      View product
                    </Link>
                  ) : (
                    <ZoneLink
                      href="/contact"
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Unavailable · Ask for a replacement
                    </ZoneLink>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <aside className="min-w-0 space-y-4">
          {accountOrder.bankTransfer && !accountOrder.paid ? (
            <section className="rounded-lg border border-primary/20 bg-primary-subtle p-5">
              <h2 className="font-display text-sm font-semibold text-ink">
                {accountOrder.paymentTerms?.pastDue
                  ? "Invoice past due"
                  : accountOrder.paymentTerms
                    ? `Net ${accountOrder.paymentTerms.netDays} invoice`
                    : "Awaiting bank transfer"}
              </h2>
              <p className="mt-1 font-display text-sm text-ink-secondary">
                Invoice {accountOrder.invoice.number} ·{" "}
                {formatPrice(accountOrder.total)}
                {accountOrder.paymentTerms
                  ? ` · Due ${formatDueDay(accountOrder.paymentTerms.dueDay)}`
                  : ""}
              </p>
              <div className="mt-3">
                <BankTransfer
                  invoiceNumber={accountOrder.invoice.number}
                  instructions={accountOrder.bankTransfer.instructions}
                  paymentTerms={accountOrder.paymentTerms}
                />
              </div>
            </section>
          ) : null}
          <section className="rounded-lg border border-border bg-bg p-5">
            <h2 className="font-display text-sm font-semibold text-ink">
              Summary
            </h2>
            <dl className="mt-4 space-y-2 font-display text-sm">
              <div className="flex justify-between gap-3 border-t border-border pt-2 font-semibold">
                <dt className="text-ink">Total</dt>
                <dd className="text-ink">{formatPrice(order.total)}</dd>
              </div>
            </dl>
            {order.paymentMethodTitle ? (
              <p className="mt-4 font-display text-xs text-muted">
                Payment method · {order.paymentMethodTitle}
              </p>
            ) : null}
          </section>

          {order.shipments.length > 0 ? (
            <ShipmentTracking shipments={order.shipments} />
          ) : (
            <section className="rounded-xl border border-border bg-bg p-5">
              <h2 className="text-sm font-semibold">Shipment tracking</h2>
              <p className="mt-2 text-sm leading-6 text-ink-secondary">
                Tracking is not available for this order yet. Check back here
                for carrier details.
              </p>
            </section>
          )}

          {shippingLines.length > 0 ? (
            <section className="rounded-lg border border-border bg-bg p-5">
              <h2 className="font-display text-sm font-semibold text-ink">
                Shipping address
              </h2>
              <address className="mt-3 space-y-1 not-italic font-display text-sm text-ink-secondary">
                {shippingLines.map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </address>
            </section>
          ) : null}

          {billingLines.length > 0 ? (
            <section className="rounded-lg border border-border bg-bg p-5">
              <h2 className="font-display text-sm font-semibold text-ink">
                Billing address
              </h2>
              <address className="mt-3 space-y-1 not-italic font-display text-sm text-ink-secondary">
                {billingLines.map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </address>
            </section>
          ) : null}

          {order.customerNote ? <OrderNote note={order.customerNote} /> : null}
        </aside>
      </div>
    </PortalFrame>
  );
}
