import Link from "next/link";
import type { FunctionReturnType } from "convex/server";
import { api } from "@ths/backend/api";
import { OrderStatusBadge } from "./order-status-badge";
import { AccountIcon } from "./account-icon";

export function PortalOrders({
  orders,
  empty,
}: {
  orders: FunctionReturnType<typeof api.account.orders>["page"];
  /** Replaces the first-order invitation, e.g. when filters match nothing. */
  empty?: React.ReactNode;
}) {
  if (!orders.length && empty) return <div className="px-6 py-12 text-center">{empty}</div>;
  if (!orders.length)
    return (
      <div className="px-6 py-12 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-surface text-muted">
          <AccountIcon name="orders" className="size-6" />
        </span>
        <h3 className="mt-4 text-sm font-semibold">
          Your practice&apos;s orders belong here
        </h3>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-ink-secondary">
          Once you or a teammate places an order, you can follow it, view its
          invoice, and order the supplies again.
        </p>
        <Link
          href="/products"
          className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline"
        >
          Browse products <AccountIcon name="arrow" />
        </Link>
      </div>
    );
  return (
    <div>
      <div
        aria-hidden="true"
        className="hidden grid-cols-[minmax(0,1fr)_120px_140px] gap-4 border-b border-border bg-surface/50 px-6 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted md:grid"
      >
        <span>Order</span>
        <span>Status</span>
        <span className="text-right">Total & details</span>
      </div>
      <ul className="divide-y divide-border">
        {orders.map((order) => (
          <li
            key={order._id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3 px-5 py-5 transition-colors hover:bg-surface/40 sm:px-6 md:grid-cols-[minmax(0,1fr)_120px_140px] md:items-center"
          >
            <div className="min-w-0">
              <Link
                className="break-words text-sm font-semibold text-ink hover:text-primary hover:underline"
                href={`/account/orders/${order._id}`}
              >
                {order.orderNumber}
              </Link>
              <p className="mt-1 text-xs leading-5 text-muted">
                {new Date(order.createdAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}{" "}
                · {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Placed by {order.placedBy.isMe ? "you" : order.placedBy.name}
              </p>
            </div>
            <div className="justify-self-end md:justify-self-start">
              <OrderStatusBadge status={order.status} />
            </div>
            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-right md:col-span-1 md:block md:border-0 md:pt-0">
              <p className="text-sm font-semibold tabular-nums">
                {new Intl.NumberFormat("en-US", {
                  style: "currency",
                  currency: order.currency,
                }).format(order.total)}
              </p>
              <div className="flex items-center gap-4 md:mt-1 md:justify-end">
                <Link
                  href={`/account/orders/${order._id}/invoice`}
                  aria-label={`Invoice for ${order.orderNumber}`}
                  className="inline-flex min-h-11 items-center text-xs font-medium text-ink-secondary hover:text-primary hover:underline"
                >
                  {order.invoiceNumber
                    ? `Invoice ${order.invoiceNumber}`
                    : "Invoice"}
                </Link>
                <Link
                  href={`/account/orders/${order._id}`}
                  aria-label={`View order ${order.orderNumber}`}
                  className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  View order <AccountIcon name="arrow" className="size-3.5" />
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
