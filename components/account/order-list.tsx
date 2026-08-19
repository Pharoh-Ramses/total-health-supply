import Link from "next/link";

import { OrderSourceBadge } from "@/components/account/order-source-badge";
import { OrderStatusBadge } from "@/components/account/order-status-badge";
import { ReorderButton } from "@/components/account/reorder-button";
import { formatOrderDate } from "@/lib/commerce/format";
import type { PortalOrderSummary } from "@/lib/payload/commerce-types";
import { formatPrice } from "@/lib/utils";

type OrderListProps = {
  orders: PortalOrderSummary[];
  emptyMessage?: string;
  showReorder?: boolean;
};

export function OrderList({
  orders,
  emptyMessage = "No orders yet.",
  showReorder = true,
}: OrderListProps) {
  if (orders.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface px-6 py-10 text-center">
        <p className="font-display text-sm text-ink-secondary">{emptyMessage}</p>
        <Link
          href="/products"
          className="mt-4 inline-flex font-display text-sm font-medium text-primary hover:underline"
        >
          Browse catalog
        </Link>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <ul className="divide-y divide-border">
        {orders.map((order) => {
          const reorderableCount = order.lineItems.filter(
            (line) => line.canReorder,
          ).length;

          return (
            <li
              key={order.id}
              className="flex flex-col gap-4 bg-bg px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/account/orders/${order.id}`}
                    className="font-display text-sm font-semibold text-ink hover:text-primary"
                  >
                    Order {order.orderNumber ?? order.id.slice(0, 8)}
                  </Link>
                  <OrderStatusBadge status={order.status} />
                  <OrderSourceBadge order={order} />
                </div>
                <p className="font-display text-xs text-muted">
                  {formatOrderDate(order.dateCreated)} · {order.itemCount}{" "}
                  {order.itemCount === 1 ? "item" : "items"}
                  {order.trackingNumber ? ` · ${order.trackingNumber}` : ""}
                </p>
                <p className="line-clamp-2 text-sm text-ink-secondary">
                  {order.lineItems
                    .slice(0, 3)
                    .map((line) => line.name)
                    .join(", ")}
                  {order.lineItems.length > 3 ? "…" : ""}
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-start gap-3 sm:items-end">
                <p className="font-display text-lg font-semibold text-ink">
                  {formatPrice(order.total)}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/account/orders/${order.id}`}
                    className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-surface px-3.5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface-raised"
                  >
                    View details
                  </Link>
                  {showReorder && reorderableCount > 0 ? (
                    <ReorderButton kind="order" id={order.id} />
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
